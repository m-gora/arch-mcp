import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { searchArchitecture, clearSearchCache } from "./search.js";

describe("architecture search", () => {
  let root: string | undefined;
  const architecture = () => ({ id: "test", path: root!, registeredAt: "2026-01-01" });

  afterEach(async () => {
    clearSearchCache();
    if (root) await rm(root, { recursive: true, force: true });
    root = undefined;
  });

  async function setup() {
    root = await mkdtemp(join(tmpdir(), "arch-mcp-search-test-"));
    for (const chapter of ["02-architecture-constraints", "05-building-block-view", "08-concepts"]) {
      await mkdir(join(root, chapter), { recursive: true });
    }
  }

  async function put(chapter: string, slug: string, markdown: string) {
    await writeFile(join(root!, chapter, `${slug}.md`), markdown, "utf8");
  }

  it("ranks title and summary hits, and returns the matching section", async () => {
    await setup();
    await put("05-building-block-view", "event-store", `---\ntitle: Event Store\nsummary: Durable event retention.\ntags: [events]\nstatus: active\n---\n\n# Event Store\n\n## Responsibilities\nRetain events for replay.\n`);
    await put("08-concepts", "archive-policy", `---\ntitle: Archive Policy\nsummary: Keep historical records.\ntags: [storage]\nstatus: accepted\n---\n\n# Archive Policy\n\n## Details\nA retention strategy handles old records.\n`);

    const result = await searchArchitecture(architecture(), { query: "event retention" });
    expect(result.results[0]).toMatchObject({ id: "05/event-store", title: "Event Store", section: "Responsibilities" });
    expect(result.results[0]?.score).toEqual(expect.any(Number));
  });

  it("supports collection, chapter, tag, and status filters", async () => {
    await setup();
    await put("05-building-block-view", "order-service", `---\ntitle: Order Service\nsummary: Handles orders.\ntags: [orders]\nstatus: active\n---\n\n## Description\nProcesses customer orders.\n`);
    await put("02-architecture-constraints", "technical-constraints", `---\ntitle: Technical Constraints\nsummary: Order processing limits.\ntags: [orders]\nstatus: accepted\n---\n\n## Runtime\nOrders are processed by a hosted runtime.\n`);

    const result = await searchArchitecture(architecture(), { query: "orders", chapter: 2, type: "constraints", tag: "orders", status: "accepted" });
    expect(result.results).toHaveLength(1);
    expect(result.results[0]).toMatchObject({ id: "02/technical-constraints", chapter: 2, type: "chapter", chapterType: "constraints", page: "technical" });
  });

  it("tokenizes identifiers and supports prefix and fuzzy matching", async () => {
    await setup();
    await put("05-building-block-view", "adr-0003-order-service", `---\ntitle: OrderService\nsummary: EventRelay handles requests.\n---\n\n## Responsibilities\nUses event-relay for durable order events.\n\n## Diagram\n\`\`\`mermaid\nsequenceDiagram\nparticipant API as Notification Service\nAPI->>Broker: publish event\n\`\`\`\n`);

    expect((await searchArchitecture(architecture(), { query: "orderServ" })).results[0]?.id).toBe("05/adr-0003-order-service");
    expect((await searchArchitecture(architecture(), { query: "adr 0003" })).results[0]?.id).toBe("05/adr-0003-order-service");
    expect((await searchArchitecture(architecture(), { query: "event-relqy" })).results[0]?.id).toBe("05/adr-0003-order-service");
    expect((await searchArchitecture(architecture(), { query: "notification service" })).results[0]?.section).toBe("Diagram");
    expect((await searchArchitecture(architecture(), { query: "participant" })).results).toHaveLength(0);
  });

  it("refreshes changed, added, and deleted files without restarting", async () => {
    await setup();
    await put("05-building-block-view", "component-a", `---\ntitle: Component A\nsummary: Initial component.\n---\n\n## Description\nAlpha service.\n`);
    expect((await searchArchitecture(architecture(), { query: "alpha" })).results).toHaveLength(1);

    await put("05-building-block-view", "component-a", `---\ntitle: Component A\nsummary: Updated component.\n---\n\n## Description\nBeta service.\n`);
    await put("05-building-block-view", "component-b", `---\ntitle: Component B\nsummary: Added component.\n---\n\n## Description\nBeta worker.\n`);
    expect((await searchArchitecture(architecture(), { query: "beta" })).results.map((item) => item.id)).toEqual(expect.arrayContaining(["05/component-a", "05/component-b"]));
    expect((await searchArchitecture(architecture(), { query: "alpha" })).results).toHaveLength(0);

    await rm(join(root!, "05-building-block-view", "component-a.md"));
    expect((await searchArchitecture(architecture(), { query: "beta" })).results.map((item) => item.id)).toEqual(["05/component-b"]);
  });

  it("skips malformed files and rejects empty or stopword-only queries", async () => {
    await setup();
    await put("05-building-block-view", "broken", "not frontmatter");
    await put("05-building-block-view", "valid", `---\ntitle: Valid Component\nsummary: Event delivery.\n---\n\n## Details\nPublishes events.\n`);
    expect((await searchArchitecture(architecture(), { query: "events" })).results).toHaveLength(1);
    await expect(searchArchitecture(architecture(), { query: "the and of" })).rejects.toThrow("at least one searchable word");
  });
});
