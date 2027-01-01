import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FederatedHit } from "@/lib/search/query";

const search = vi.fn();
const findCollection = vi.fn();
const log = vi.fn();
const config = vi.fn();

vi.mock("@/lib/search/query", async (original) => ({
  ...(await original<typeof import("@/lib/search/query")>()),
  meiliFederatedSearch: (...a: unknown[]) => search(...a),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    llmPrompt: { findUnique: async () => null },
    searchConfig: { findUnique: async () => config() },
    processingLog: { create: async (a: unknown) => log(a) },
    collection: {
      findFirst: (...a: unknown[]) => findCollection(...a),
      findUnique: async () => null,
    },
  },
}));

type Call = { name: string; arguments: Record<string, unknown> };
type Body = {
  think: boolean;
  tools: { function: { name: string } }[];
  messages: { role: string; content: string; images?: string[] }[];
};
let bodies: Body[] = [];
let turns: (Call[] | string)[] = [];
/** Reply to the "do they mean it?" question. */
let verdict = "";

const hit = (id: string, index = "stickers"): FederatedHit => ({
  index,
  id,
  slug: `s-${id}`,
  title: `Item ${id}`,
});

async function run(q = "birthday", over: object = {}) {
  const { runAgentSearch } = await import("@/lib/search/run-agent");
  return runAgentSearch({ q, userId: BigInt(7), ...over });
}

/** Last tool reply the model received before turn `n`. */
const toolReply = (n: number) =>
  JSON.parse(bodies[n]!.messages.at(-1)!.content) as Record<string, unknown>;

beforeEach(() => {
  bodies = [];
  turns = [];
  verdict = '{"means":"x","verdict":"serious"}';
  search.mockReset();
  log.mockReset();
  config.mockReset();
  findCollection.mockReset();
  search.mockResolvedValue({ engine: "meili", hits: [hit("1"), hit("2")] });
  vi.stubEnv("OLLAMA_BASE_URL", "http://ollama.test");
  vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
    const body = JSON.parse(init.body) as Body & { format?: unknown };
    if (body.format) {
      return Response.json({ message: { content: verdict }, done_reason: "stop" });
    }
    bodies.push(body);
    const turn = turns.shift();
    if (turn === undefined) return new Response("down", { status: 500 });
    return Response.json({
      message:
        typeof turn === "string"
          ? { content: turn }
          : { content: "", tool_calls: turn.map((f) => ({ function: f })) },
      done_reason: "stop",
    });
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("search agent", () => {
  it("keeps results from earlier searches and shows only the chosen ones", async () => {
    search
      .mockResolvedValueOnce({ engine: "meili", hits: [hit("1", "posters")] })
      .mockResolvedValueOnce({ engine: "meili", hits: [hit("clip-9", "clips")] });
    turns = [
      [{ name: "search", arguments: { q: "birthday", types: ["poster"] } }],
      [{ name: "search", arguments: { q: "birthday", types: ["clip"] } }],
      [
        {
          name: "present_results",
          arguments: { ids: ["clip:9", "poster:1"], message: "Two  finds." },
        },
      ],
    ];
    const out = await run();
    expect(out.hits.map((h) => h.id)).toEqual(["clip-9", "1"]);
    expect(out.message).toBe("Two finds.");
    expect(out.planFallback).toBe(false);
    expect(search.mock.calls[0]![0]).toMatchObject({
      filters: { types: ["poster"] },
    });
    expect(bodies.every((b) => b.think === false)).toBe(true);
  });

  it("tells the model about a bad filter and lets it recover", async () => {
    turns = [
      [{ name: "search", arguments: { q: "x", types: ["memes"] } }],
      [{ name: "search", arguments: { q: "x" } }],
      "Here you go.",
    ];
    const out = await run();
    expect(toolReply(1).error).toMatch(/Unknown type "memes"/);
    expect(search).toHaveBeenCalledTimes(1);
    expect(out.hits).toHaveLength(2);
    expect(out.message).toBe("Here you go.");
  });

  it("only suggests actions, and only for items it found", async () => {
    turns = [
      [{ name: "search", arguments: { q: "x" } }],
      [
        { name: "propose_action", arguments: { action: "favourite", ids: ["sticker:99"] } },
      ],
      [
        {
          name: "propose_action",
          arguments: { action: "create_collection", ids: ["sticker:1"], name: "Party" },
        },
      ],
      [{ name: "present_results", arguments: { ids: ["sticker:1"], message: "ok" } }],
    ];
    const out = await run();
    expect(toolReply(2).error).toMatch(/Unknown ids: sticker:99/);
    expect(out.actions).toEqual([
      {
        type: "create_collection",
        name: "Party",
        items: [{ subjectType: "sticker", subjectId: "1", title: "Item 1" }],
      },
    ]);
  });

  it("looks up collections by the session user, not the model", async () => {
    findCollection.mockResolvedValue(null);
    turns = [
      [{ name: "search", arguments: { q: "x" } }],
      [
        {
          name: "propose_action",
          arguments: {
            action: "add_to_collection",
            ids: ["sticker:1"],
            collection_slug: "someone-elses",
            userId: 1,
          },
        },
      ],
      "done",
    ];
    const out = await run();
    expect(findCollection.mock.calls[0]![0]).toMatchObject({
      where: { slug: "someone-elses", userId: BigInt(7) },
    });
    expect(out.actions).toEqual([]);
  });

  it("offers no personal tools without a user and no visual tool without an image", async () => {
    turns = ["nothing"];
    await run("x", { userId: null });
    const names = bodies[0]!.tools.map((t) => t.function.name);
    expect(names).toContain("search");
    expect(names).not.toContain("propose_action");
    expect(names).not.toContain("list_my_collections");
    expect(names).not.toContain("visual_search");
  });

  it("searches the user's own words when the model never searches or is down", async () => {
    turns = ["I cannot help"];
    const quiet = await run("red balloon");
    expect(quiet.planFallback).toBe(true);
    // The reply still reaches the user, and the log says why, without the query.
    expect(quiet.message).toBe("I cannot help");
    await vi.waitFor(() => expect(log).toHaveBeenCalledTimes(1));
    const entry = JSON.stringify(log.mock.calls[0], (_k, v) =>
      typeof v === "bigint" ? String(v) : v,
    );
    expect(entry).toContain("text only");
    expect(entry).not.toContain("red balloon");
    expect(search).toHaveBeenLastCalledWith(
      expect.objectContaining({ q: "red balloon", mode: "hybrid" }),
    );
    turns = [];
    const down = await run("red balloon");
    expect(down.hits).toHaveLength(2);
    expect(down.planFallback).toBe(true);
  });

  it("shows the support note only when the model asks for it", async () => {
    turns = [
      [{ name: "show_support_note", arguments: {} }],
      "I'm sorry it's this hard right now.",
    ];
    const out = await run("i can't do this anymore");
    expect(out.supportNote).toBe(true);
    expect(out.message).toBe("I'm sorry it's this hard right now.");

    // Results still show, and not searching isn't a failure.
    expect(out.hits).toHaveLength(2);
    expect(out.planFallback).toBe(false);
    expect(log).not.toHaveBeenCalled();

    // An admin can show the note alone.
    search.mockClear();
    config.mockReturnValue({ resultsWithSupportNote: false });
    turns = [[{ name: "show_support_note", arguments: {} }], "Take care."];
    const alone = await run("i can't do this anymore");
    expect(alone).toMatchObject({ supportNote: true, hits: [], message: "Take care." });
    expect(search).not.toHaveBeenCalled();

    // A settings failure never costs the note.
    config.mockRejectedValue(new Error("db down"));
    turns = [[{ name: "show_support_note", arguments: {} }], "Take care."];
    expect(await run("i can't do this anymore")).toMatchObject({ supportNote: true });

    // The note survives the model failing afterwards.
    turns = [[{ name: "show_support_note", arguments: {} }]];
    expect((await run("i can't do this anymore")).supportNote).toBe(true);

    // An unusable second opinion still shows the note.
    verdict = "not json";
    turns = [[{ name: "show_support_note", arguments: {} }], "Take care."];
    expect((await run("i can't do this anymore")).supportNote).toBe(true);

    // The model reached for it, but it was only an expression.
    verdict = '{"means":"annoyed at code","verdict":"everyday"}';
    turns = [
      [{ name: "show_support_note", arguments: {} }],
      [{ name: "search", arguments: { q: "bug" } }],
      [{ name: "present_results", arguments: { ids: ["sticker:1"], message: "Squash it!" } }],
    ];
    expect(await run("this bug is killing me")).toMatchObject({
      supportNote: false,
      message: "Squash it!",
    });

    // The agent overlooked a quiet hint; the check before it didn't.
    verdict = '{"means":"feels unwanted","verdict":"serious"}';
    turns = ["I'm glad you're here."];
    expect(await run("everyone would be better off without me")).toMatchObject({
      supportNote: true,
      message: "I'm glad you're here.",
    });
    expect(bodies.at(-1)!.messages[0]!.content).toContain("may be struggling");

    // A failed check alone never puts the note on an ordinary search.
    verdict = "not json";
    turns = ["Here you go."];
    expect((await run("birthday card for mum")).supportNote).toBe(false);

    turns = ["Nothing to add."];
    expect((await run("monday mood")).supportNote).toBe(false);
  });

  it("stops after five rounds and keeps what it found", async () => {
    turns = Array.from({ length: 9 }, () => [
      { name: "search", arguments: { q: "again" } },
    ]);
    const out = await run();
    expect(bodies).toHaveLength(5);
    expect(out.hits).toHaveLength(2);
  });
});
