/** The home page's prints section is drawn for two sheets. */
export const HOME_SHEETS = 2;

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
