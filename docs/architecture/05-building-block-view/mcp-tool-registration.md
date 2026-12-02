---
title: MCP Tool Registration
summary: Ten stable tools include metadata overview and BM25+-ranked search alongside typed collection and chapter operations.
status: active
tags: []
updated: 2026-11-18
level: component
---

# MCP Tool Registration

## Description
The registration layer exposes a compact set of root, discovery, collection, and chapter operations. `arch_overview` returns metadata for broad orientation; `arch_search` ranks matching document sections without returning their bodies. Search uses the server's lazy in-memory MiniSearch index. Type-specific authoring semantics are selected through parameters and provided on demand by `arch_describe`. Validation stays in the server so its errors can explain missing fields, invalid diagrams, and likely corrections.

## Diagram
```mermaid
flowchart TB
  MCPServer --> Registry
  MCPServer --> Overview
  MCPServer --> Search
  Search --> SearchIndex[(MiniSearch index)]
  SearchIndex --> MarkdownFiles[(Local Markdown files)]
  MCPServer --> Describe
  MCPServer --> Lint
  MCPServer --> CollectionTools
  MCPServer --> ChapterTools
  CollectionTools --> TypeDefinitions
  ChapterTools --> TypeDefinitions
```

## Responsibilities
- Register the ten stable MCP tools
- Route free-text search to the MiniSearch index and return compact section pointers
- Route collection and chapter types to the corresponding definitions
- Provide on-demand examples and actionable validation errors

## Interfaces
- MCP SDK McpServer registration API
- Loose JSON tool envelopes
- Collection and chapter definitions
- Document workflow handlers
