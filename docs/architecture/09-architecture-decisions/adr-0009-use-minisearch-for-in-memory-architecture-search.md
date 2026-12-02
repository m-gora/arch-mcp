---
title: Use MiniSearch for in-memory architecture search
summary: Add ranked section search with MiniSearch BM25+ over a lazy in-memory index of local architecture documents.
status: accepted
tags:
  - search
  - discovery
  - bm25
updated: 2026-12-02
date: 2026-12-02
supersedes: []
superseded-by: null
---

# Use MiniSearch for in-memory architecture search

| Field | Value |
|---|---|
| Issue | Overview metadata alone cannot find relevant architecture sections for specific queries. |
| Decision | Add `arch_search` using MiniSearch BM25+ over section-level records in a lazy, per-architecture in-memory index. |
| Status | Accepted, 2026-12-02 |

## Status
Accepted, 2026-12-02
Supersedes: none
Superseded by: none

## The Problem
Architecture users need ranked, section-level discovery across document bodies without loading every body into the initial context.

## Context
Architecture roots contain local Markdown documents and are expected to remain small enough for an in-process index. The MCP server is a long-lived process during a harness session, while documents may also be edited directly on disk. Existing `arch_overview` is intentionally metadata-only and supports broad orientation, not free-text ranking.

### Assumptions
- Local Markdown files remain the canonical source of truth.
- A server process normally serves multiple tool calls, allowing an in-memory index to be reused.
- Checking file hashes across a small architecture corpus on each search is acceptable.

### Constraints
- Search must remain local and must not require a separate service or persistent index.
- Search results should stay compact and omit document bodies.
- Each server process owns its own cache; separate MCP processes do not share an index.

## Options Considered
- **MiniSearch with a lazy in-memory section index and BM25+ ranking**
- FlexSearch with its own relevance scoring and prefix-oriented matching
- A hand-rolled BM25F index with project-specific ranking and tokenization
- Keep `arch_overview` as the only discovery mechanism

## Decision
Add `arch_search` as a separate discovery tool. Index one record per H2 section (or a body record when no H2 sections exist), including title, tags, summary, identifier, heading, and body. Use MiniSearch BM25+ scoring with field boosts, prefix and fuzzy matching, and optional type, chapter, tag, and status filters. Build the index lazily per architecture in memory, refreshing changed and deleted records from local file hashes on each search. Return ranked section pointers and metadata, not content bodies.

## Rationale
MiniSearch provides BM25+ ranking, field boosts, prefix search, and fuzzy search in a small in-memory library. A section-level index fits the existing targeted-read tools: search locates the likely section, then `collection_read` or `chapter_read` retrieves its contents. Hash-based refresh keeps external file edits visible without adding a persistent-index lifecycle. Keeping search separate from `arch_overview` preserves the distinction between broad orientation and specific-topic retrieval.

## Consequences
The server gains the MiniSearch dependency and a tenth MCP tool. Search ranking is lexical, not semantic; synonyms are not expanded. MiniSearch's field scoring is not a custom BM25F cross-field model, so field boosts and tokenizer behavior may need evaluation as query patterns evolve. The cache is lost on server restart, and each search reads current documents to detect changes. Multiple server processes do not coordinate their indexes or writes.

## Notes
- The tokenizer splits camelCase and kebab-case identifiers while retaining compounds, and retains Mermaid labels while removing common diagram syntax.
- `arch_overview` remains the recommended entry point for broad questions; `arch_search` is for specific topics.

## Notes
Related to [ADR-0007: Group collection operations and fixed chapter operations into a compact MCP tool surface](./adr-0007-group-collection-operations-and-fixed-chapter-operations-into-a-compact-mcp-tool-surface.md). That decision describes the compact tool surface before `arch_search` was added; this ADR extends it without changing its collection/chapter grouping.
