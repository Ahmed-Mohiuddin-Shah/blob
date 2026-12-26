/** The home page's prints section is drawn for two sheets. */
export const HOME_SHEETS = 2;
export const HOME_POSTERS = 6;
export const HOME_CLIPS = 6;

/**
 * The chosen sheets in their order, then the latest ones for any place left:
 * one was chosen, or a chosen sheet has since been deleted.
 */
export function homeSheetIds(
  chosen: bigint[],
  ready: { id: bigint }[],
  latest: { id: bigint }[],
): bigint[] {
  const usable = new Set(ready.map((s) => s.id));
  const ids = [
    ...chosen.filter((id) => usable.has(id)),
    ...latest.map((s) => s.id),
  ];
  return [...new Set(ids)].slice(0, HOME_SHEETS);
}

/** Empty featured list = latest. Missing chosen ids are skipped, then filled. */
export function homeFeaturedIds(
  chosen: bigint[],
  usable: { id: bigint }[],
  latest: { id: bigint }[],
  cap: number,
): bigint[] {
  if (!chosen.length) return latest.map((s) => s.id).slice(0, cap);
  const ok = new Set(usable.map((s) => s.id));
  const ids = [
    ...chosen.filter((id) => ok.has(id)),
    ...latest.map((s) => s.id),
  ];
  return [...new Set(ids)].slice(0, cap);
}

export type HomeClipRef = { kind: "clip" | "post"; id: bigint };

export function parseHomeClipRef(raw: string): HomeClipRef | null {
  const m = /^(?:(clip|post):)?(\d+)$/.exec(raw.trim());
  if (!m) return null;
  return { kind: m[1] === "post" ? "post" : "clip", id: BigInt(m[2]!) };
}

export function homeClipRefs(
  chosen: string[],
  usable: HomeClipRef[],
  latest: HomeClipRef[],
  cap: number,
): HomeClipRef[] {
  const key = (r: HomeClipRef) => `${r.kind}:${r.id}`;
  if (!chosen.length) return latest.slice(0, cap);
  const ok = new Set(usable.map(key));
  const picked = chosen
    .map(parseHomeClipRef)
    .filter((r): r is HomeClipRef => !!r && ok.has(key(r)));
  const seen = new Set(picked.map(key));
  const fill = latest.filter((r) => !seen.has(key(r)));
  return [...picked, ...fill].slice(0, cap);
}
