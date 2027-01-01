#!/usr/bin/env node
/**
 * How often does search find what people expect? Run it before a change, after
 * a reindex, and after captions are approved, then compare.
 *
 *   node scripts/search-quality.mjs cases.json --save before.json
 *   node scripts/search-quality.mjs cases.json --compare before.json
 *
 * cases.json: [{ "q": "cat in the rain", "expect": ["sticker:12", "poster:4"] }]
 * Types: sticker, poster, clip, post, collection, print (print:sheet-3), blobber.
 * It talks HTTP, so it also works against an older deployment.
 *
 * Env: BLOB_URL (default http://localhost:3000), SEARCH_MODE (default keywords),
 * BLOB_COOKIE (a member's Cookie header; hybrid needs it).
 */
import { readFileSync, writeFileSync } from "node:fs";

const TOP = 10;
const SCOPE = {
  sticker: "stickers",
  poster: "posters",
  clip: "clips",
  post: "clips",
  collection: "collections",
  print: "prints",
  blobber: "blobbers",
};
const base = (process.env.BLOB_URL || "http://localhost:3000").replace(/\/$/, "");
const mode = process.env.SEARCH_MODE || "keywords";
const cookie = process.env.BLOB_COOKIE;

const [file, ...flags] = process.argv.slice(2);
const flag = (name) => {
  const i = flags.indexOf(name);
  return i >= 0 ? flags[i + 1] : undefined;
};
if (!file) {
  console.error("usage: search-quality.mjs cases.json [--save out.json] [--compare before.json]");
  process.exit(1);
}

async function search(q, scope) {
  const qs = new URLSearchParams({ q, mode, scope, limit: String(TOP) });
  const res = await fetch(`${base}/api/search?${qs}`, {
    headers: cookie ? { cookie } : {},
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  return (await res.json()).hits.map((h) => h.id);
}

const byType = {};
const missed = [];
for (const { q, expect } of JSON.parse(readFileSync(file, "utf8"))) {
  for (const want of expect) {
    const [type, id] = want.split(":");
    if (!SCOPE[type]) throw new Error(`Unknown type in "${want}"`);
    const docId = type === "clip" || type === "post" ? `${type}-${id}` : id;
    const row = (byType[type] ??= { found: 0, total: 0 });
    row.total += 1;
    if ((await search(q, SCOPE[type])).includes(docId)) row.found += 1;
    else missed.push(`${q} → ${want}`);
  }
}

const before = flag("--compare")
  ? JSON.parse(readFileSync(flag("--compare"), "utf8"))
  : {};
let worse = false;
console.log(`Found in the top ${TOP} (${mode}, ${base})`);
for (const [type, { found, total }] of Object.entries(byType)) {
  const old = before[type];
  const drop = old && found / total < old.found / old.total;
  worse ||= Boolean(drop);
  console.log(
    `  ${type.padEnd(11)} ${found}/${total}${old ? `  was ${old.found}/${old.total}${drop ? "  WORSE" : ""}` : ""}`,
  );
}
if (missed.length) console.log(`Missed:\n  ${missed.join("\n  ")}`);
if (flag("--save")) writeFileSync(flag("--save"), JSON.stringify(byType, null, 2));
process.exit(worse ? 1 : 0);
