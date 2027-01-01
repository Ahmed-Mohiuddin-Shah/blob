import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ollamaChat, ollamaModel } from "@/lib/ollama/client";
import type { EnrichJobPayload } from "@/lib/jobs/payload-types";
import { runEnrich } from "@/lib/search/enrich-run";
import { defaultResolvedMetaPrompts } from "@/lib/search/prompt-defaults";
import { transcriptFromSegments } from "@/lib/whisper/client";

type Body = {
  model: string;
  think: boolean;
  format?: unknown;
  messages: { content: string; images?: string[] }[];
  options: { num_ctx: number };
};

const caption = (n = 1) =>
  JSON.stringify({
    caption: `a cat on slide ${n}`,
    scenario: "funny reply",
    tags: ["CAT", "RAIN", "HAT", "BLUE", `SLIDE${n}`],
  });

let bodies: Body[] = [];
let replies: ((b: Body) => unknown)[] = [];

function reply(content: string, extra: object = {}) {
  return () => ({ message: { content }, done_reason: "stop", ...extra });
}

beforeEach(() => {
  bodies = [];
  replies = [];
  vi.stubEnv("OLLAMA_BASE_URL", "http://ollama.test");
  vi.stubEnv("OLLAMA_MODEL", "");
  vi.stubEnv("OLLAMA_VISION_MODEL", "");
  vi.stubEnv("OLLAMA_AGENT_MODEL", "");
  vi.stubEnv("WHISPER_BASE_URL", "");
  vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
    const body = JSON.parse(init.body) as Body;
    bodies.push(body);
    const next = replies.shift() ?? reply(caption(bodies.length));
    return Response.json(next(body));
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function png(): Promise<Buffer> {
  const sharp = (await import("sharp")).default;
  return sharp({
    create: { width: 1600, height: 800, channels: 3, background: "#336699" },
  })
    .webp()
    .toBuffer();
}

function payload(over: Partial<EnrichJobPayload>): EnrichJobPayload {
  return {
    kind: "poster_enrich",
    subject: "poster",
    subjectId: "1",
    title: "t",
    motion: false,
    sources: [{ glassObjectId: "a", mimeType: "image/webp" }],
    stillFallback: null,
    hasAudio: false,
    prompts: defaultResolvedMetaPrompts(),
    ...over,
  };
}

describe("ollama client", () => {
  it("turns thinking off and uses one model for both roles", async () => {
    await ollamaChat({
      model: ollamaModel("agent"),
      messages: [{ role: "user", content: "hi" }],
    });
    expect(bodies[0]).toMatchObject({
      model: "qwen3.5:4b",
      think: false,
      options: { num_ctx: 8192 },
    });
    expect(ollamaModel("vision")).toBe(ollamaModel("agent"));
    vi.stubEnv("OLLAMA_AGENT_MODEL", "other:1b");
    expect(ollamaModel("agent")).toBe("other:1b");
    expect(ollamaModel("vision")).toBe("qwen3.5:4b");
  });

  it("reports a reply that ran out of tokens before answering", async () => {
    replies = [reply("", { done_reason: "length" })];
    await expect(
      ollamaChat({ model: "m", messages: [{ role: "user", content: "hi" }] }),
    ).rejects.toThrow(/token limit/);
  });
});

describe("captions", () => {
  it("captions a WebP poster as a still, large enough to read text", async () => {
    const image = await png();
    const out = await runEnrich(payload({}), async () => image);
    expect(out.aiCaption).toContain("cat");
    expect(bodies).toHaveLength(1);
    expect(bodies[0]!.format).toBeTruthy();
    expect(bodies[0]!.messages[0]!.content).not.toContain("storyboard");
    const sharp = (await import("sharp")).default;
    const sent = await sharp(
      Buffer.from(bodies[0]!.messages[0]!.images![0]!, "base64"),
    ).metadata();
    expect(sent.width).toBe(1024);
  });

  it("reads all 20 slides, four at a time, then merges", async () => {
    const image = await png();
    const sources = Array.from({ length: 20 }, (_, i) => ({
      glassObjectId: `s${i}`,
      mimeType: "image/webp",
    }));
    const seen: string[] = [];
    const out = await runEnrich(
      payload({ kind: "post_enrich", subject: "post", sources }),
      async (id) => {
        seen.push(id);
        return image;
      },
    );
    expect(seen).toHaveLength(20);
    expect(bodies.map((b) => b.messages[0]!.images?.length ?? 0)).toEqual([
      4, 4, 4, 4, 4, 0,
    ]);
    // Tags seen on any slide survive the merge.
    expect(out.aiVisualTags).toContain("SLIDE1");
    expect(out.aiVisualTags).toContain("SLIDE5");
  }, 30_000);

  it("retries once, then fails instead of inventing tags", async () => {
    const image = await png();
    const thin = reply('{"caption":"a cat","scenario":"","tags":[]}');
    replies = [thin, reply(caption())];
    await expect(runEnrich(payload({}), async () => image)).resolves.toBeTruthy();
    expect(bodies).toHaveLength(2);
    replies = [thin, thin];
    await expect(runEnrich(payload({}), async () => image)).rejects.toThrow(
      /Caption failed/,
    );
  });
});

describe("speech", () => {
  it("drops silence, music and cue labels", () => {
    expect(
      transcriptFromSegments([
        { text: " Hello there.", no_speech_prob: 0.02 },
        { text: " Thanks for watching!", no_speech_prob: 0.93 },
        { text: " [Music] (laughs) ♪♪", no_speech_prob: 0.1 },
        { text: " Bye.", no_speech_prob: 0.1 },
      ]),
    ).toBe("Hello there. Bye.");
  });
});
