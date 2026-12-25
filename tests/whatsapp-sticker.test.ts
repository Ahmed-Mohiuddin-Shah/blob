import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseDurationSec, resolveFfmpeg, run } from "@/lib/ffmpeg";
import {
  BusyError,
  convert,
  NoSoundError,
  parseTrim,
  webpFrameCount,
  WHATSAPP,
  whatsappFile,
} from "@/lib/whatsapp-sticker";

let dir: string;
const make = async (name: string, args: string[]) => {
  const out = join(dir, name);
  const { code, stderr } = await run(await resolveFfmpeg(), ["-y", ...args, out]);
  if (code !== 0) throw new Error(stderr.slice(-500));
  return new Uint8Array(await readFile(out));
};
const seconds = async (bytes: Uint8Array, name: string) => {
  const path = join(dir, name);
  await writeFile(path, bytes);
  const { stderr } = await run(await resolveFfmpeg(), ["-i", path]);
  return parseDurationSec(stderr);
};

let long: Uint8Array, silent: Uint8Array, gif: Uint8Array, still: Uint8Array;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "wa-test-"));
  const x264 = ["-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p"];
  [long, silent, gif, still] = await Promise.all([
    // Noise: as hard to compress as it gets.
    make("long.mp4", [
      "-f", "lavfi", "-i", "testsrc2=s=640x360:r=24:d=14,noise=alls=40:allf=t",
      "-f", "lavfi", "-i", "sine=440:d=14", ...x264, "-c:a", "aac", "-shortest",
    ]),
    make("silent.mp4", ["-f", "lavfi", "-i", "testsrc2=s=320x320:r=24:d=2", ...x264]),
    make("t.gif", [
      "-f", "lavfi",
      "-i", "color=red@0:s=200x100:r=10:d=1,format=rgba,drawbox=x=t*50:w=40:h=40:c=blue@1:t=fill:replace=1",
      "-filter_complex", "split[a][b];[a]palettegen=reserve_transparent=1[p];[b][p]paletteuse",
    ]),
    sharp({ create: { width: 300, height: 200, channels: 4, background: "#ff2e7a" } })
      .png().toBuffer().then((b) => new Uint8Array(b)),
  ]);
}, 60_000);
afterAll(() => rm(dir, { recursive: true, force: true }));

const all = { start: 0, length: 10 };
const check = async (bytes: Buffer) => {
  expect(bytes.length).toBeLessThanOrEqual(WHATSAPP.maxAnimationBytes);
  expect(webpFrameCount(bytes)).toBeGreaterThan(1);
  const meta = await sharp(bytes, { animated: true }).metadata();
  expect([meta.width, meta.pageHeight]).toEqual([512, 512]);
  const total = meta.delay!.reduce((a, b) => a + b, 0);
  expect(total).toBeLessThanOrEqual(10_000);
  expect(Math.min(...meta.delay!)).toBeGreaterThanOrEqual(8);
  return { meta, total };
};

describe("animation", () => {
  it("fits a long busy video into the limits", async () => {
    const { total } = await check(await convert("animation", long, "video/mp4", all));
    expect(total).toBeGreaterThan(9000);
  }, 90_000);

  it("keeps only the chosen part", async () => {
    const out = await convert("animation", silent, "video/mp4", { start: 0.5, length: 1 });
    const { total } = await check(out);
    expect(total).toBeGreaterThan(900);
    expect(total).toBeLessThan(1200);
  }, 60_000);

  it("keeps a GIF transparent", async () => {
    const out = await convert("animation", gif, "image/gif", all);
    await check(out);
    const { data } = await sharp(out).raw().toBuffer({ resolveWithObject: true });
    expect(data[3]).toBe(0);
  }, 60_000);

  it("makes a still count as animated", async () => {
    const out = await convert("animation", still, "image/png", all);
    await check(out);
    expect(webpFrameCount(out)).toBe(2);
  });

  it("does the same for a clip where nothing moves", async () => {
    const frozen = await make("frozen.gif", ["-f", "lavfi", "-i", "color=green:s=64x64:r=5:d=1"]);
    await check(await convert("animation", frozen, "image/gif", all));
  }, 30_000);
});

describe("sound", () => {
  it("is Opus, short and small enough", async () => {
    const out = await convert("sound", long, "video/mp4", { start: 3, length: 10 });
    expect(out.toString("latin1", 0, 4)).toBe("OggS");
    expect(out.includes("OpusHead")).toBe(true);
    expect(out.length).toBeLessThanOrEqual(WHATSAPP.maxSoundBytes);
    const s = await seconds(out, "s.opus");
    expect(s).toBeGreaterThan(9.5);
    expect(s).toBeLessThanOrEqual(10);
  }, 30_000);

  it("says so when there is none", async () => {
    await expect(convert("sound", silent, "video/mp4", all)).rejects.toThrow(NoSoundError);
  });
});

it("makes a strip of twelve frames", async () => {
  for (const [bytes, mime] of [[long, "video/mp4"], [gif, "image/gif"]] as const) {
    const meta = await sharp(await convert("strip", bytes, mime, all)).metadata();
    expect([meta.width, meta.height]).toEqual([12 * 96, 96]);
  }
}, 30_000);

it("reads the trim", () => {
  const read = (q: string) => parseTrim(new URLSearchParams(q));
  expect(read("")).toEqual({ start: 0, length: 10 });
  expect(read("start=1.234&length=3.06")).toEqual({ start: 1.2, length: 3.1 });
  for (const bad of ["start=-1", "length=11", "length=0", "start=x", "start=", "length=Infinity"]) {
    expect(read(bad)).toBeNull();
  }
});

describe("queue and cache", () => {
  const ask = (sourceId: string, load: () => Promise<Uint8Array>) =>
    whatsappFile({ part: "animation", sourceId, mime: "image/png", trim: all, load });

  it("converts the same thing once", async () => {
    let loads = 0;
    const load = async () => (loads++, still);
    const id = `test-${process.pid}-${Date.now()}`;
    const [a, b] = await Promise.all([ask(id, load), ask(id, load)]);
    const c = await ask(id, load);
    expect(loads).toBe(1);
    expect(a.equals(b) && a.equals(c)).toBe(true);
  });

  it("turns people away when the queue is full, and recovers", async () => {
    let open = () => {};
    const gate = new Promise<void>((r) => (open = r));
    const load = async () => {
      await gate;
      throw new Error("stop");
    };
    const jobs = Array.from({ length: 20 }, (_, i) =>
      ask(`full-${process.pid}-${Date.now()}-${i}`, load).catch((e: Error) => e),
    );
    await new Promise((r) => setTimeout(r, 100));
    open();
    const results = await Promise.all(jobs);
    expect(results.filter((r) => r instanceof BusyError)).toHaveLength(6);
    const id = `after-${process.pid}-${Date.now()}`;
    await expect(ask(id, async () => still)).resolves.toBeInstanceOf(Buffer);
  });
});
