---
title: Search Architecture Documents
summary: The agent searches a specific topic, receives ranked section pointers, and reads only the selected architecture content.
status: active
tags:
  - search
  - discovery
updated: 2026-12-02
---

# Search Architecture Documents

## Trigger
An agent needs architecture documentation about a specific topic and cannot identify the relevant document from broad overview metadata alone.

## Participants
- Coding harness
- AI coding agent
- arch-mcp stdio server
- In-memory MiniSearch index
- Local architecture Markdown files

## Diagram
```mermaid
sequenceDiagram
  actor Agent as Coding agent
  participant Server as arch-mcp
  participant Files as Local Markdown files
  participant Index as In-memory MiniSearch index
  Agent->>Server: arch_search(query, optional filters)
  Server->>Files: List documents and read current hashes
  alt First search or changed files detected
    Server->>Index: Build or refresh section records
  else Index already current
    Server->>Index: Reuse cached records
  end
  Server->>Index: Search with BM25+ ranking
  Index-->>Server: Ranked section matches
  Server-->>Agent: IDs, metadata, section pointers, scores
  Agent->>Server: collection_read or chapter_read(selected section)
  Server->>Files: Read selected document section
  Files-->>Agent: Requested content and current hash
```

## Steps
The agent uses `arch_search` for a specific topic and may narrow results with type, chapter, tag, or status filters. The server refreshes its per-architecture in-memory index against local document hashes, then returns ranked section pointers without bodies. The agent reads the most relevant result with `collection_read` or `chapter_read`; `arch_overview` remains the tool for broad orientation.

## Outcome
The agent receives focused, ranked discovery results and can retrieve only the relevant section. Changes made directly to local Markdown files are reflected on the next search without restarting the server.
