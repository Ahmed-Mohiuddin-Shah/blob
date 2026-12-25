import { createHash } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  utimes,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { parseDurationSec, probeDurationSec, resolveFfmpeg, run } from "./ffmpeg";

/**
 * Turns sticker media into the files WhatsApp takes in a sticker pack.
 * Limits: github.com/WhatsApp/stickers, Android/README.md.
 */
export const WHATSAPP = {
  side: 512,
  maxAnimationBytes: 500 * 1024,
  maxSoundBytes: 256 * 1024,
  maxSeconds: 10,
  minSeconds: 0.5,
} as const;

/** Encoders round up, and WhatsApp rejects a whole pack over one long file. */
const SAFE_SECONDS = 9.9;

export const PARTS = ["animation", "sound", "strip"] as const;
export type Part = (typeof PARTS)[number];

export const CONTENT_TYPE: Record<Part, string> = {
  animation: "image/webp",
  sound: "audio/ogg",
  strip: "image/jpeg",
};

export const STRIP_FRAMES = 12;
const STRIP_SIDE = 96;

export type Trim = { start: number; length: number };

/** Tenths of a second, so that repeated requests find the cached file. */
export function parseTrim(params: URLSearchParams): Trim | null {
  const read = (key: string, fallback: number) => {
    const raw = params.get(key);
    if (raw === null) return fallback;
    const n = Number(raw);
    return raw.trim() !== "" && Number.isFinite(n) ? Math.round(n * 10) / 10 : NaN;
  };
  const start = read("start", 0);
  const length = read("length", WHATSAPP.maxSeconds);
  const ok =
    start >= 0 &&
    start <= 3600 &&
    length >= WHATSAPP.minSeconds &&
    length <= WHATSAPP.maxSeconds;
  return ok ? { start, length } : null;
}

export class BusyError extends Error {}
export class NoSoundError extends Error {}

/**
 * Best first. Each is smaller than the one before, so the first that fits can
 * be found by halving instead of trying them all.
 */
const LADDER: readonly { fps: number; quality: number }[] = [
  { fps: 24, quality: 75 },
  { fps: 24, quality: 55 },
  { fps: 20, quality: 50 },
  { fps: 15, quality: 55 },
  { fps: 15, quality: 40 },
  { fps: 12, quality: 40 },
  { fps: 12, quality: 28 },
  { fps: 10, quality: 28 },
  { fps: 10, quality: 18 },
  { fps: 8, quality: 20 },
  { fps: 8, quality: 10 },
  { fps: 6, quality: 10 },
  { fps: 5, quality: 5 },
  { fps: 4, quality: 1 },
];

const STEP_TIMEOUT_MS = 45_000;

async function ffmpeg(args: string[]): Promise<string> {
  const { code, stderr } = await run(
    await resolveFfmpeg(),
    ["-hide_banner", "-y", ...args],
    STEP_TIMEOUT_MS,
  );
  if (code !== 0) throw new Error(`ffmpeg failed: ${stderr.slice(-400)}`);
  return stderr;
}

const cut = (t: Trim) => [
  "-ss",
  String(t.start),
  "-t",
  String(Math.min(t.length, SAFE_SECONDS)),
];

const fit = (side: number) =>
  `scale=${side}:${side}:force_original_aspect_ratio=decrease:flags=lanczos,` +
  `format=rgba,pad=${side}:${side}:(ow-iw)/2:(oh-ih)/2:color=black@0`;

/** Frames in an animated WebP. */
export function webpFrameCount(bytes: Uint8Array): number {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let n = 0;
  for (let at = 12; at + 8 <= b.length; ) {
    if (b.toString("latin1", at, at + 4) === "ANMF") n++;
    const size = b.readUInt32LE(at + 4);
    at += 8 + size + (size % 2);
  }
  return n;
}

async function encodeMotion(src: string, dir: string, trim: Trim): Promise<Buffer> {
  const attempt = async (rung: number) => {
    const { fps, quality } = LADDER[rung]!;
    const out = join(dir, `a${rung}.webp`);
    await ffmpeg([
      ...cut(trim),
      "-i",
      src,
      "-an",
      "-vf",
      `fps=${fps},${fit(WHATSAPP.side)}`,
      "-c:v",
      "libwebp_anim",
      "-pix_fmt",
      "yuva420p",
      "-quality",
      String(quality),
      "-compression_level",
      "4",
      "-loop",
      "0",
      out,
    ]);
    return readFile(out);
  };

  let best: Buffer | null = null;
  let low = 0;
  let high = LADDER.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    const bytes = await attempt(mid);
    if (bytes.length <= WHATSAPP.maxAnimationBytes) {
      best = bytes;
      high = mid - 1;
    } else {
      low = mid + 1;
    }
  }
  if (!best) throw new Error("Too detailed for a WhatsApp sticker");
  return best;
}

/**
 * WhatsApp doesn't mix still and animated stickers in a pack. Two frames make a
 * still count as animated. An encoder joins equal frames, so the second one
 * differs in a corner nobody can see.
 */
async function encodeStill(src: string): Promise<Buffer> {
  const { side } = WHATSAPP;
  const raw = await sharp(src)
    .rotate()
    .resize(side, side, {
      fit: "contain",
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .ensureAlpha()
    .raw()
    .toBuffer();
  const second = Buffer.from(raw);
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const i = (y * side + x) * 4;
      second[i + 3] = second[i + 3]! > 8 ? second[i + 3]! - 8 : 8;
    }
  }
  for (const quality of [90, 75, 60, 40, 20]) {
    const bytes = await sharp(Buffer.concat([raw, second]), {
      raw: { width: side, height: side * 2, channels: 4, pageHeight: side },
    })
      .webp({ quality, alphaQuality: 90, delay: [1000, 1000], loop: 0 })
      .toBuffer();
    if (bytes.length <= WHATSAPP.maxAnimationBytes) return bytes;
  }
  throw new Error("Too detailed for a WhatsApp sticker");
}

async function encodeSound(src: string, dir: string, trim: Trim): Promise<Buffer> {
  const { stderr } = await run(await resolveFfmpeg(), ["-hide_banner", "-i", src]);
  if (!/Stream #.*Audio:/.test(stderr)) throw new NoSoundError("No sound");
  const out = join(dir, "s.opus");
  await ffmpeg([
    ...cut(trim),
    "-i",
    src,
    "-vn",
    "-ac",
    "1",
    // Evening out the loudness leaves gaps in the timestamps; the resampler
    // fills them. WhatsApp for iOS refuses files with gaps.
    "-af",
    "loudnorm,aresample=48000:async=1:first_pts=0",
    "-c:a",
    "libopus",
    "-b:a",
    "32k",
    "-map_metadata",
    "-1",
    out,
  ]);
  const bytes = await readFile(out);
  if (bytes.length > WHATSAPP.maxSoundBytes) throw new Error("Sound too large");
  // The part of the clip that was kept may lie past the end of the sound.
  const kept = parseDurationSec(
    (await run(await resolveFfmpeg(), ["-hide_banner", "-i", out])).stderr,
  );
  if (!kept || kept < 0.05) throw new NoSoundError("No sound in this part");
  return bytes;
}

async function encodeStrip(src: string, dir: string): Promise<Buffer> {
  const seconds = await probeDurationSec(src, await resolveFfmpeg());
  const out = join(dir, "strip.jpg");
  await ffmpeg([
    "-i",
    src,
    "-an",
    "-vf",
    `fps=${(STRIP_FRAMES / seconds).toFixed(4)}:round=up,` +
      `scale=${STRIP_SIDE}:${STRIP_SIDE}:force_original_aspect_ratio=increase,` +
      `crop=${STRIP_SIDE}:${STRIP_SIDE},` +
      `tpad=stop_mode=clone:stop=${STRIP_FRAMES},tile=${STRIP_FRAMES}x1`,
    "-frames:v",
    "1",
    "-q:v",
    "4",
    out,
  ]);
  return readFile(out);
}

export async function convert(
  part: Part,
  bytes: Uint8Array,
  mime: string,
  trim: Trim,
): Promise<Buffer> {
  const dir = await mkdtemp(join(tmpdir(), "blob-wa-"));
  try {
    const src = join(dir, "src");
    await writeFile(src, bytes);
    if (part === "sound") return await encodeSound(src, dir, trim);
    if (part === "strip") return await encodeStrip(src, dir);
    const moving = mime.startsWith("video/") || mime === "image/gif";
    if (!moving) return await encodeStill(src);
    const out = await encodeMotion(src, dir, trim);
    // A GIF with one frame, or a clip where nothing moves.
    if (webpFrameCount(out) > 1) return out;
    const frame = join(dir, "frame.png");
    await ffmpeg([...cut(trim), "-i", src, "-frames:v", "1", frame]);
    return await encodeStill(frame);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/* One conversion keeps a processor busy for seconds, and anyone may ask. */
const MAX_RUNNING = 2;
const MAX_WAITING = 12;
let running = 0;
const waiting: (() => void)[] = [];

async function limited<T>(work: () => Promise<T>): Promise<T> {
  if (running >= MAX_RUNNING) {
    if (waiting.length >= MAX_WAITING) throw new BusyError("Busy");
    // Whoever finishes hands its place over, so `running` stays right.
    await new Promise<void>((go) => waiting.push(go));
  } else {
    running++;
  }
  try {
    return await work();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else running--;
  }
}

const CACHE_DIR = join(tmpdir(), "blob-whatsapp");
const MAX_CACHE_BYTES = 256 * 1024 * 1024;
const inFlight = new Map<string, Promise<Buffer>>();

async function trimCache(): Promise<void> {
  const files = await Promise.all(
    (await readdir(CACHE_DIR)).map(async (name) => {
      const path = join(CACHE_DIR, name);
      const s = await stat(path).catch(() => null);
      return { path, size: s?.size ?? 0, used: s?.mtimeMs ?? 0 };
    }),
  );
  let total = files.reduce((sum, f) => sum + f.size, 0);
  for (const f of files.sort((a, b) => a.used - b.used)) {
    if (total <= MAX_CACHE_BYTES) return;
    await rm(f.path, { force: true });
    total -= f.size;
  }
}

/**
 * `sourceId` must change whenever the source bytes do. Check access first: the
 * cache knows nothing about who asks.
 */
export async function whatsappFile(opts: {
  part: Part;
  sourceId: string;
  mime: string;
  trim: Trim;
  load: () => Promise<Uint8Array>;
}): Promise<Buffer> {
  const { part, sourceId, mime, trim, load } = opts;
  const at = part === "strip" ? "" : `${trim.start}:${trim.length}`;
  const key = createHash("sha256").update(`1|${sourceId}|${part}|${at}`).digest("hex");
  const path = join(CACHE_DIR, key);

  const pending = inFlight.get(key);
  if (pending) return pending;

  const job = (async () => {
    const cached = await readFile(path).catch(() => null);
    if (cached) {
      const now = new Date();
      await utimes(path, now, now).catch(() => {});
      return cached;
    }
    const out = await limited(async () => convert(part, await load(), mime, trim));
    try {
      await mkdir(CACHE_DIR, { recursive: true });
      const partial = `${path}.${process.pid}.tmp`;
      await writeFile(partial, out);
      await rename(partial, path);
      await trimCache();
    } catch (err) {
      console.warn("WhatsApp cache write failed:", err);
    }
    return out;
  })();
  inFlight.set(key, job);
  try {
    return await job;
  } finally {
    inFlight.delete(key);
  }
}
