/**
 * Speech → text through a whisper.cpp `whisper-server`. No Prisma — remote
 * workers import it.
 */
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { resolveFfmpeg, run } from "../ffmpeg";

/** Segments above this are music or silence, where Whisper invents text. */
const MAX_NO_SPEECH_PROB = 0.6;

export function isWhisperConfigured(): boolean {
  return Boolean(process.env.WHISPER_BASE_URL?.trim());
}

type WhisperSegment = { text?: string; no_speech_prob?: number };

/** Join spoken segments; drop non-speech and bracketed cues like [Music]. */
export function transcriptFromSegments(segments: WhisperSegment[]): string {
  return segments
    .filter((s) => (s.no_speech_prob ?? 0) <= MAX_NO_SPEECH_PROB)
    .map((s) => (s.text ?? "").replace(/\[[^\]]*\]|\([^)]*\)|♪+/g, " "))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Decode to the 16 kHz mono WAV that Whisper expects. */
export async function extractSpeechWav(bytes: Buffer): Promise<Buffer> {
  const dir = await mkdtemp(join(tmpdir(), "blob-speech-"));
  const src = join(dir, "in");
  const out = join(dir, "out.wav");
  try {
    await writeFile(src, bytes);
    const { code, stderr } = await run(
      await resolveFfmpeg(),
      ["-y", "-i", src, "-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", out],
      120_000,
    );
    if (code !== 0) {
      throw new Error(`Audio extract failed: ${stderr.slice(-300)}`);
    }
    return await readFile(out);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Transcribe in the spoken language. Empty string when nobody speaks. */
export async function transcribeWav(wav: Buffer): Promise<string> {
  const base = process.env.WHISPER_BASE_URL?.trim().replace(/\/$/, "");
  if (!base) throw new Error("WHISPER_BASE_URL is not set");
  const key = process.env.WHISPER_API_KEY?.trim();

  const form = new FormData();
  form.set(
    "file",
    new Blob([new Uint8Array(wav)], { type: "audio/wav" }),
    "speech.wav",
  );
  form.set("response_format", "verbose_json");
  // whisper-server assumes English unless told otherwise.
  form.set("language", "auto");
  form.set("temperature", "0");

  const res = await fetch(`${base}/inference`, {
    method: "POST",
    headers: key ? { Authorization: `Bearer ${key}` } : undefined,
    body: form,
    signal: AbortSignal.timeout(180_000),
  });
  if (!res.ok) {
    throw new Error(`Whisper ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }
  const data = (await res.json()) as {
    error?: string;
    text?: string;
    segments?: WhisperSegment[];
  };
  if (data.error) throw new Error(`Whisper: ${data.error}`);
  return transcriptFromSegments(data.segments ?? [{ text: data.text }]);
}
