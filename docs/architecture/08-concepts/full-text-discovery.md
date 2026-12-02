---
title: Full-Text Architecture Discovery
summary: MiniSearch ranks architecture sections with BM25+ using a lazy in-memory index over local Markdown documents.
status: accepted
tags:
  - search
  - discovery
  - bm25
updated: 2026-12-02
kind: pattern
scope: system
applies-to:
  - 05/mcp-tool-registration
decisions:
  - 09/adr-0009-use-minisearch-for-in-memory-architecture-search
---

# Full-Text Architecture Discovery

## Status
Accepted, 2026-12-02

## Purpose
Find relevant architecture sections for a specific topic without requiring the agent to read every document or send broad document bodies into context.

## Description
`arch_search` uses MiniSearch's BM25+ scoring over section-level records. Each H2 section is indexed separately; documents without H2 sections use a body record. The index searches title, tags, summary, document identifier, section heading, and section body, with higher boosts for titles and other compact discovery fields than for body text.

The index is created lazily in memory for each registered architecture. On every search the server checks the current Markdown files and their content hashes, re-indexes changed files, removes deleted files, and skips malformed files. The Markdown files remain the source of truth; the index is neither persisted nor shared between server processes.

The tokenizer handles camelCase, kebab-case, and document identifiers, retaining compound terms as well as their parts. Mermaid syntax is removed while node labels and messages remain searchable. Search supports prefix and fuzzy matching, plus type, chapter, tag, and status filters. Results are ranked document-section pointers with metadata only; they do not include section bodies.

## Guidelines
- Use `arch_overview` for broad orientation and `arch_search` for a specific topic or question.
- Read a matching section with `collection_read` or `chapter_read` before relying on its full content.
- Treat local Markdown as canonical; the in-memory search index is disposable and rebuilt or refreshed from file hashes.
- Expect lexical ranking rather than semantic synonym expansion; use distinctive terms, identifiers, or glossary vocabulary where possible.

## Related decisions
- [adr-0009-use-minisearch-for-in-memory-architecture-search](../09-architecture-decisions/adr-0009-use-minisearch-for-in-memory-architecture-search.md)
