import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { claimTempRoot } from "@/lib/temp-root";

const savedTmp = process.env.TMPDIR;
let base: string;

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), "temp-root-test-"));
});
afterEach(() => {
  if (savedTmp === undefined) delete process.env.TMPDIR;
  else process.env.TMPDIR = savedTmp;
  rmSync(base, { recursive: true, force: true });
});

function leftover(name: string): string {
  const dir = join(base, name);
  mkdirSync(join(dir, "blob-enc-abc"), { recursive: true });
  writeFileSync(join(dir, "blob-enc-abc", "src.mp4"), "x");
  return dir;
}

function startTicks(pid: number): string {
  if (process.platform !== "linux") return "0";
  return readFileSync(`/proc/${pid}/stat`, "utf8").split(") ")[1]!.split(" ")[19]!;
}

it("removes folders of stopped processes only, and moves temp files to its own", () => {
  // A live process, found the way the code under test names its own folder.
  const sleeper = spawn("sleep", ["30"]);
  try {
    const script = `import(${JSON.stringify(join(process.cwd(), "lib/temp-root.ts"))}).then((m) => { m.claimTempRoot(${JSON.stringify(base)}); process.exit(0); })`;
    expect(spawnSync(process.execPath, ["--import", "tsx", "-e", script]).status).toBe(0);
    const [gone] = readdirSync(base);
    mkdirSync(join(base, gone!, "blob-enc-abc"));

    const running = leftover(`blob-run-${sleeper.pid}-${startTicks(sleeper.pid!)}`);
    // Same id as a live process, but from before a container restart.
    const reusedId = leftover(`blob-run-${sleeper.pid}-1`);
    const unrelated = leftover("blob-run-notes");

    const dir = claimTempRoot(base);

    expect(existsSync(join(base, gone!))).toBe(false);
    expect(existsSync(join(running, "blob-enc-abc", "src.mp4"))).toBe(true);
    if (process.platform === "linux") expect(existsSync(reusedId)).toBe(false);
    expect(existsSync(unrelated)).toBe(true);
    expect(tmpdir()).toBe(dir);
    expect(readdirSync(dir)).toEqual([]);
  } finally {
    sleeper.kill();
  }
});
