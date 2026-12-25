export type NavDirection = "forward" | "back" | "across";

/** Deeper slides forward, up slides back, anything else crossfades. */
export function navDirection(from: string, to: string): NavDirection {
  const f = from.split("/").filter(Boolean);
  const t = to.split("/").filter(Boolean);
  if (f.length === 0 || t.length === 0) return "across";
  const inside = (outer: string[], inner: string[]) =>
    inner.length > outer.length && outer.every((part, i) => part === inner[i]);
  if (inside(f, t)) return "forward";
  if (inside(t, f)) return "back";
  return "across";
}

/** Pages that share a menu change in place instead of as whole pages. */
export function pageKey(pathname: string): string {
  const [first] = pathname.split("/").filter(Boolean);
  return first === "admin" || first === "profile" ? `/${first}` : pathname;
}
