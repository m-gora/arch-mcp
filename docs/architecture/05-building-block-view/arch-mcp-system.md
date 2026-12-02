---
title: arch-mcp System
summary: Ten MCP tools expose metadata overview, BM25+-ranked section search, guidance, and typed document operations over local Markdown.
status: active
tags: []
updated: 2026-11-18
level: system
---

# arch-mcp System

## Description
The diagram shows the main runtime and code boundaries. The harness launches the MCP server through stdio. The server exposes root tools plus generic collection and chapter operations. Type-specific definitions provide validation and rendering; handlers share the core document model to access local Markdown. The registry remains server-owned local configuration.

## Diagram
```mermaid
flowchart LR
  H[Coding harness] <-->|MCP stdio| S[arch-mcp server]
  S --> T[10 MCP tools]
  T --> R[Registry and overview tools]
  T --> Q[Section search]
  Q --> I[(Lazy in-memory MiniSearch index)]
  I --> F[(Local Markdown files)]
  T --> C[Collection operations]
  T --> P[Chapter operations]
  C --> D[Type definitions and validation]
  P --> D
  D --> W[Document workflows]
  W --> M[Core document model]
  M --> F[(Local Markdown files)]
  S --> J[(Registry JSON)]
```

## Responsibilities
- Expose the ten-tool MCP interface, including full-text section search
- Validate collection and chapter content
- Preserve readable Markdown with lightweight discovery metadata

## Interfaces
- Coding harness through MCP stdio
- Local registry JSON file
- Local architecture Markdown directories
