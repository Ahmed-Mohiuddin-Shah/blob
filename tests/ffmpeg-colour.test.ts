import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { colourFixArgs, resolveFfmpeg, run } from "@/lib/ffmpeg";

it("decodes a video tagged with a reserved colour matrix, and leaves others alone", async () => {
  const dir = mkdtempSync(join(tmpdir(), "colour-test-"));
  try {
    const ffmpeg = await resolveFfmpeg();
    const plain = join(dir, "plain.mp4");
    const tagged = join(dir, "tagged.mp4");
    await run(ffmpeg, ["-f", "lavfi", "-i", "testsrc2=s=64x64:r=4:d=0.5", "-pix_fmt", "yuv420p", plain]);
    await run(ffmpeg, ["-i", plain, "-c", "copy", "-bsf:v", "h264_metadata=matrix_coefficients=3", tagged]);
    const decode = async (file: string, fix: string[]) =>
      (await run(ffmpeg, [...fix, "-i", file, "-frames:v", "1", "-f", "null", "-"])).code;

    expect(colourFixArgs((await run(ffmpeg, ["-i", plain])).stderr)).toEqual([]);
    const fix = colourFixArgs((await run(ffmpeg, ["-i", tagged])).stderr);
    expect(await decode(tagged, [])).not.toBe(0);
    expect(await decode(tagged, fix)).toBe(0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it("recognises the line FFmpeg printed for the sticker that failed", () => {
  const line =
    "  Stream #0:0[0x1](und): Video: h264 (High) (avc1 / 0x31637661), yuv420p(tv, reserved, progressive), 220x220, 787 kb/s, 10 fps, 10 tbr, 90k tbn (default)";
  expect(colourFixArgs(line)).toEqual(["-bsf:v", "h264_metadata=matrix_coefficients=2"]);
});
