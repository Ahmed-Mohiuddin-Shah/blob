/** Finding and running ffmpeg. Free of app and Prisma imports: the worker uses it too. */
import { spawn } from "node:child_process";

export async function resolveFfmpeg(): Promise<string> {
  try {
    const mod = await import("ffmpeg-static");
    const p = (mod as { default?: string }).default ?? (mod as unknown as string);
    if (p) return p;
  } catch {
    /* PATH */
  }
  return "ffmpeg";
}

export function run(
  bin: string,
  args: string[],
  timeoutMs?: number,
): Promise<{ code: number; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, {
      stdio: ["ignore", "ignore", "pipe"],
      timeout: timeoutMs,
      killSignal: "SIGKILL",
    });
    let stderr = "";
    child.stderr?.on("data", (d: Buffer) => {
      stderr += d.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => resolve({ code: code ?? 1, stderr }));
  });
}

/** Null when ffmpeg reports none, as for a still picture. */
export function parseDurationSec(stderr: string): number | null {
  const m = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(stderr);
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null;
}

export async function probeDurationSec(
  path: string,
  ffmpeg: string,
): Promise<number> {
  const { stderr } = await run(ffmpeg, ["-i", path]);
  return Math.max(0.1, parseDurationSec(stderr) ?? 1);
}

/**
 * Some apps write "reserved" as the colour matrix. Players ignore it, but FFmpeg
 * refuses to convert such frames. Options to put before `-i` so it is read as
 * "not specified". Takes what `ffmpeg -i` printed about the file.
 */
export function colourFixArgs(stderr: string): string[] {
  const codec = /Video: (h264|hevc)\b[^\n]*\((?:tv|pc), reserved\b/.exec(stderr)?.[1];
  return codec ? ["-bsf:v", `${codec}_metadata=matrix_coefficients=2`] : [];
}
