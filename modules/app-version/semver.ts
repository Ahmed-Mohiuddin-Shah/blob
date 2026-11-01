import type { AppVersionParts } from "./types";

/** `MAJOR.MINOR.BUGFIX+BUILD` — all four parts required non-negative integers. */
const VERSION_RE = /^(\d+)\.(\d+)\.(\d+)\+(\d+)$/;

export function parseAppVersion(raw: string): AppVersionParts | null {
  const m = String(raw).trim().match(VERSION_RE);
  if (!m) return null;
  return {
    major: Number(m[1]),
    minor: Number(m[2]),
    bugfix: Number(m[3]),
    build: Number(m[4]),
  };
}

export function isValidAppVersion(raw: string): boolean {
  return parseAppVersion(raw) !== null;
}

/** Negative if a < b, 0 if equal, positive if a > b. */
export function compareAppVersions(
  a: AppVersionParts,
  b: AppVersionParts,
): number {
  return (
    a.major - b.major ||
    a.minor - b.minor ||
    a.bugfix - b.bugfix ||
    a.build - b.build
  );
}

export function formatAppVersion(p: AppVersionParts): string {
  return `${p.major}.${p.minor}.${p.bugfix}+${p.build}`;
}
