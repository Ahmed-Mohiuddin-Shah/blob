import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resolveFfmpeg } from "@/lib/ffmpeg";

const h = vi.hoisted(() => ({
  create: vi.fn(),
  findUnique: vi.fn(),
  update: vi.fn(),
  download: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    asset: { create: h.create, findUnique: h.findUnique, update: h.update },
  },
}));
vi.mock("@/lib/private-prism", () => ({ ensurePrivatePrism: async () => "p" }));
vi.mock("@/lib/glass", () => ({
  getGlass: () => ({
    objects: {
      upload: async () => ({ object_id: "o", size: 1 }),
      download: h.download,
    },
  }),
  deleteGlassObjectBestEffort: vi.fn(),
  discardReplacedMediaGlass: vi.fn(),
}));

import { createAssetFromBytes } from "@/lib/composition";
import { sourceHasAudioStream, stickerWantsMuteGif } from "@/lib/mute-gif";

const doc = { objects: [{ type: "media", kind: "video", asset_id: "7" }] };
let dir: string;
let withSound: Uint8Array<ArrayBuffer>;
let silent: Uint8Array<ArrayBuffer>;

beforeAll(async () => {
  const ffmpeg = await resolveFfmpeg();
  dir = mkdtempSync(join(tmpdir(), "blob-audio-"));
  const make = (name: string, audio: string[]) => {
    const out = join(dir, name);
    execFileSync(
      ffmpeg,
      ["-f", "lavfi", "-i", "testsrc2=s=64x64:r=10:d=1", ...audio,
       "-c:v", "libx264", "-pix_fmt", "yuv420p", "-t", "1", out],
      { stdio: "ignore" },
    );
    return new Uint8Array(readFileSync(out));
  };
  withSound = make("sound.mp4", ["-f", "lavfi", "-i", "sine=d=1", "-c:a", "aac"]);
  silent = make("silent.mp4", []);
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));
beforeEach(() => {
  vi.resetAllMocks();
  h.create.mockResolvedValue({ id: BigInt(7) });
});

const upload = (bytes: Uint8Array) =>
  createAssetFromBytes({
    userId: BigInt(1),
    glassPrivatePrismId: "p",
    bytes,
    declaredMime: "video/mp4",
  });

describe("sticker source audio", () => {
  it("records whether an uploaded video has sound", async () => {
    await upload(withSound);
    await upload(silent);
    expect(h.create.mock.calls.map((c) => c[0].data.hasAudio)).toEqual([true, false]);
  });

  it("corrects an old asset wrongly stored without sound", async () => {
    h.findUnique.mockResolvedValue({ id: BigInt(7), hasAudio: false, glassObjectId: "o" });
    h.download.mockResolvedValue(new Response(withSound));
    const hasAudioStream = await sourceHasAudioStream(doc);
    expect(hasAudioStream).toBe(true);
    expect(stickerWantsMuteGif({ documentJson: doc, hasAudioStream })).toBe(false);
    expect(h.update).toHaveBeenCalledWith({
      where: { id: BigInt(7) },
      data: { hasAudio: true },
    });
  });

  it("keeps a silent video on the GIF path", async () => {
    h.findUnique.mockResolvedValue({ id: BigInt(7), hasAudio: false, glassObjectId: "o" });
    h.download.mockResolvedValue(new Response(silent));
    expect(await sourceHasAudioStream(doc)).toBe(false);
    expect(h.update).not.toHaveBeenCalled();
  });

  it("does not claim silence when the original can't be read", async () => {
    h.findUnique.mockResolvedValue({ id: BigInt(7), hasAudio: false, glassObjectId: "o" });
    h.download.mockRejectedValue(new Error("down"));
    expect(await sourceHasAudioStream(doc)).toBeNull();
  });
});
