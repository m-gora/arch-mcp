import MiniSearch, { type SearchResult } from "minisearch";
import { listMarkdownFiles, readMarkdownDocument, type ArchitectureRegistration } from "@arch-mcp/core";
import { collectionDefinitions, collectionTypes } from "./definitions.js";
import { extractSections } from "./generic-documents.js";

export interface ArchitectureSearchInput {
  query: string;
  type?: string;
  chapter?: number;
  tag?: string;
  status?: string;
  limit?: number;
}

interface SearchDocument {
  id: string;
  fileId: string;
  type: string;
  chapter: number;
  page: string;
  status: string;
  tags: string[];
  title: string;
  summary: string;
  identifier: string;
  heading: string;
  body: string;
}

interface CachedFile {
  hash: string;
  documents: SearchDocument[];
}

interface ArchitectureIndex {
  root: string;
  index: MiniSearch<SearchDocument>;
  files: Map<string, CachedFile>;
}

const stopWords = new Set([
  "a", "an", "and", "are", "as", "at", "be", "by", "for", "from", "in", "into", "is", "it", "of", "on", "or", "that", "the", "their", "this", "to", "was", "were", "with",
]);

const cache = new Map<string, ArchitectureIndex>();
const refreshes = new Map<string, Promise<void>>();

function tokenize(text: string): string[] {
  const camelSplit = text.replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2").replace(/([a-z0-9])([A-Z])/g, "$1 $2");
  const terms: string[] = [];
  for (const raw of camelSplit.match(/[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*/gu) ?? []) {
    const compound = raw.toLowerCase();
    if (!stopWords.has(compound)) terms.push(compound);
    for (const part of compound.split(/[-_]+/)) {
      if (!stopWords.has(part)) terms.push(part);
    }
  }
  return terms;
}

function createIndex(): MiniSearch<SearchDocument> {
  return new MiniSearch<SearchDocument>({
    fields: ["title", "tags", "summary", "identifier", "heading", "body"],
    storeFields: ["fileId", "type", "chapter", "page", "status", "tags", "title", "summary", "heading"],
    tokenize,
  });
}

function typeForChapter(chapter: number): string {
  return collectionTypes.find((type) => collectionDefinitions[type].chapter === chapter) ?? "chapter";
}

function chapterName(chapter: number): string {
  const names: Record<number, string> = { 1: "introduction", 2: "constraints", 3: "context", 4: "strategy", 12: "glossary" };
  return names[chapter] ?? "";
}

function fixedPage(chapter: number, slug: string): string {
  const pages: Record<number, Record<string, string>> = {
    1: { requirements: "requirements", "quality-goals": "quality-goals", stakeholders: "stakeholders" },
    2: { "technical-constraints": "technical", "organizational-constraints": "organizational", conventions: "conventions" },
    3: { "business-context": "business", "technical-context": "technical" },
    4: { strategy: "strategy" },
  };
  return pages[chapter]?.[slug] ?? slug;
}

function plainSearchText(value: string): string {
  return value
    .replace(/```mermaid\s*([\s\S]*?)```/gi, (_match, source: string) => source.split(/\r?\n/)
      .filter((line) => !/^\s*(?:(?:flowchart|graph)\s+(?:TD|TB|BT|RL|LR)\b|(?:sequenceDiagram|classDiagram|stateDiagram(?:-v2)?|erDiagram|journey|gantt|pie|mindmap|timeline)\b\s*$|end\s*$|autonumber\s*$)/i.test(line))
      .map((line) => line.replace(/^\s*(?:participant|actor|subgraph|alt|else|loop|opt|par|rect|activate|deactivate)\b\s*/i, " ")
        .replace(/^\s*note\s+(?:left|right|over)\b/i, " "))
      .join(" "))
    .replace(/```[\w-]*\s*([\s\S]*?)```/g, "$1")
    .replace(/<[^>]+>/g, " ");
}

function searchDocuments(file: { id: string; chapter: number }, frontmatter: Record<string, unknown>, body: string): SearchDocument[] {
  const sections = extractSections(body);
  const entries = Object.keys(sections).length
    ? Object.entries(sections)
    : [[file.chapter <= 4 ? "Body" : "", body.replace(/^# .*?(?:\r?\n|$)/, "").trim()] as [string, string]];
  const type = typeForChapter(file.chapter);
  const tags = Array.isArray(frontmatter.tags) ? frontmatter.tags.filter((tag): tag is string => typeof tag === "string") : [];
  const title = typeof frontmatter.title === "string" ? frontmatter.title : "";
  const summary = typeof frontmatter.summary === "string" ? frontmatter.summary : "";
  const status = typeof frontmatter.status === "string" ? frontmatter.status : "";
  const slug = file.id.slice(3);
  const chapter = chapterName(file.chapter);
  const page = chapter && chapter !== "glossary" ? fixedPage(file.chapter, slug) : "";

  return entries.map(([heading, content], index) => ({
    id: `${file.id}::${index}`,
    fileId: file.id,
    type,
    chapter: file.chapter,
    page,
    status,
    tags,
    title,
    summary,
    identifier: slug,
    heading,
    body: plainSearchText(content),
  }));
}

async function refreshIndex(architecture: ArchitectureRegistration, state: ArchitectureIndex): Promise<void> {
  const files = await listMarkdownFiles(architecture.path);
  const currentPaths = new Set(files.map((file) => file.path));

  for (const [path, cachedFile] of state.files) {
    if (!currentPaths.has(path)) {
      for (const document of cachedFile.documents) state.index.remove(document);
      state.files.delete(path);
    }
  }

  for (const file of files) {
    let document;
    try { document = await readMarkdownDocument(file.path); }
    catch {
      const previous = state.files.get(file.path);
      if (previous) for (const indexed of previous.documents) state.index.remove(indexed);
      state.files.set(file.path, { hash: "invalid", documents: [] });
      continue;
    }
    const previous = state.files.get(file.path);
    if (previous?.hash === document.hash) continue;
    if (previous) for (const indexed of previous.documents) state.index.remove(indexed);

    try {
      const documents = searchDocuments(file, document.frontmatter, document.body);
      state.index.addAll(documents);
      state.files.set(file.path, { hash: document.hash, documents });
    } catch {
      state.files.set(file.path, { hash: document.hash, documents: [] });
    }
  }
}

async function synchronizedRefresh(architecture: ArchitectureRegistration, state: ArchitectureIndex): Promise<void> {
  const key = architecture.id;
  const previous = refreshes.get(key) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => { release = resolve; });
  const queued = previous.then(() => current);
  refreshes.set(key, queued);
  await previous;
  try { await refreshIndex(architecture, state); }
  finally {
    release();
    if (refreshes.get(key) === queued) refreshes.delete(key);
  }
}

export async function searchArchitecture(architecture: ArchitectureRegistration, input: ArchitectureSearchInput): Promise<{ architecture: string; query: string; results: Array<Record<string, unknown>> }> {
  const terms = tokenize(input.query);
  if (!terms.length) throw new Error("query: provide at least one searchable word; the query cannot be empty or contain only common words.");
  const validTypes = [...collectionTypes, "introduction", "constraints", "context", "strategy", "glossary", "chapter", ...Array.from({ length: 12 }, (_, index) => String(index + 1))];
  if (input.type && !validTypes.includes(input.type)) throw new Error(`type '${input.type}' is not recognized. Choose a collection type, fixed chapter type, or chapter number from 1 to 12.`);
  if (input.chapter !== undefined && (!Number.isInteger(input.chapter) || input.chapter < 1 || input.chapter > 12)) {
    throw new Error("chapter: choose an arc42 chapter number from 1 to 12.");
  }
  const state = cache.get(architecture.id);
  const index = !state || state.root !== architecture.path
    ? { root: architecture.path, index: createIndex(), files: new Map<string, CachedFile>() }
    : state;
  cache.set(architecture.id, index);
  await synchronizedRefresh(architecture, index);

  const results = index.index.search(input.query, {
    combineWith: "OR",
    boost: { title: 4, tags: 3, summary: 2, heading: 2, identifier: 2, body: 1 },
    prefix: (term) => term.length >= 3,
    fuzzy: (term) => term.length >= 5 ? 0.2 : false,
    filter: (result: SearchResult) => {
      const fields = result as SearchResult & SearchDocument;
      if (input.chapter !== undefined && fields.chapter !== input.chapter) return false;
      if (input.type && fields.type !== input.type && String(fields.chapter) !== input.type && chapterName(fields.chapter) !== input.type) return false;
      if (input.tag && !fields.tags.includes(input.tag)) return false;
      if (input.status && fields.status !== input.status) return false;
      return true;
    },
  });

  const uniqueResults = new Map<string, SearchResult>();
  for (const result of results) {
    const fields = result as SearchResult & SearchDocument;
    if (!uniqueResults.has(fields.fileId)) uniqueResults.set(fields.fileId, result);
  }
  const limit = Math.max(1, Math.min(25, input.limit ?? 10));
  return {
    architecture: architecture.id,
    query: input.query,
    results: [...uniqueResults.values()].slice(0, limit).map((result) => {
      const fields = result as SearchResult & SearchDocument;
      const sectionResult: Record<string, unknown> = {
        id: fields.fileId,
        type: fields.type,
        chapter: fields.chapter,
        title: fields.title,
        summary: fields.summary,
        score: result.score,
      };
      if (fields.heading) sectionResult.section = fields.heading;
      if (fields.page) sectionResult.page = fields.page;
      if (fields.type === "chapter") sectionResult.chapterType = chapterName(fields.chapter);
      return sectionResult;
    }),
  };
}

export function clearSearchCache(): void {
  cache.clear();
}
