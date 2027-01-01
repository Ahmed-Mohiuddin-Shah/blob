import { mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * When a process started, or null if there is none. A restarted container reuses
 * process ids, so an id alone cannot tell whether a folder's owner still runs.
 */
function startedAt(pid: number): string | null {
  if (process.platform === "linux") {
    try {
      // Field 22. Count from after the name, which may contain spaces.
      const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
      return stat.slice(stat.lastIndexOf(")") + 2).split(" ")[19]!;
    } catch {
      return null;
    }
  }
  try {
    process.kill(pid, 0);
    return "0";
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "EPERM" ? "0" : null;
  }
}

/**
 * Give this process its own temp folder and delete those of processes that are gone.
 * Jobs clean up after themselves, but not when the process is killed, for example
 * for using too much memory. Call once at startup, before any work.
 */
export function claimTempRoot(base = tmpdir()): string {
  const own = `blob-run-${process.pid}-${startedAt(process.pid)}`;
  for (const name of readdirSync(base)) {
    const owner = /^blob-run-(\d+)-(\d+)$/.exec(name);
    if (!owner || (name !== own && startedAt(Number(owner[1])) === owner[2])) continue;
    try {
      rmSync(join(base, name), { recursive: true, force: true });
      console.log(`Removed temp files of a stopped process: ${name}`);
    } catch (err) {
      console.warn(`Could not remove ${name}:`, err);
    }
  }
  const dir = join(base, own);
  mkdirSync(dir, { recursive: true });
  // os.tmpdir() and FFmpeg read this on every call.
  process.env.TMPDIR = dir;
  return dir;
}
