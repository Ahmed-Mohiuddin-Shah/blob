/** Poster SVG allowlist. No new XML dependency — strip known script vectors. */

const MAX_SVG_BYTES = 8 * 1024 * 1024;

export function looksLikeSvg(bytes: Uint8Array): boolean {
  const head = new TextDecoder("utf-8", { fatal: false })
    .decode(bytes.subarray(0, 256))
    .replace(/^\uFEFF/, "")
    .trimStart()
    .toLowerCase();
  return head.startsWith("<svg") || head.startsWith("<?xml");
}

/**
 * Sanitize SVG bytes. Throws when the file is not SVG, too large, or still
 * unsafe after stripping scripts / event handlers / javascript URLs.
 */
export function sanitizeSvg(bytes: Uint8Array): Uint8Array {
  if (bytes.byteLength === 0) throw new Error("SVG empty");
  if (bytes.byteLength > MAX_SVG_BYTES) {
    throw new Error("SVG too large (max 8 MiB)");
  }
  if (!looksLikeSvg(bytes)) throw new Error("Not an SVG");

  let text = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  text = text.replace(/^\uFEFF/, "");

  if (!/<svg[\s>]/i.test(text)) throw new Error("Not an SVG");

  text = text.replace(/<script\b[\s\S]*?<\/script>/gi, "");
  text = text.replace(/<foreignObject\b[\s\S]*?<\/foreignObject>/gi, "");
  text = text.replace(/<(iframe|embed|object|link|meta)\b[\s\S]*?<\/\1>/gi, "");
  text = text.replace(/<(iframe|embed|object|link|meta)\b[^>]*\/?>/gi, "");
  text = text.replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "");
  text = text.replace(
    /\s(?:xlink:)?href\s*=\s*("|')\s*(?:javascript:|data:text\/html)[\s\S]*?\1/gi,
    "",
  );
  text = text.replace(/javascript:/gi, "");

  if (
    /<script\b/i.test(text) ||
    /<foreignObject\b/i.test(text) ||
    /\son[a-z]+\s*=/i.test(text) ||
    /javascript:/i.test(text)
  ) {
    throw new Error("SVG rejected after sanitize");
  }

  return new TextEncoder().encode(text);
}

export function svgDimensions(bytes: Uint8Array): {
  width: number | null;
  height: number | null;
} {
  const text = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  const width = numAttr(text, "width");
  const height = numAttr(text, "height");
  if (width && height) return { width, height };
  const vb = /viewBox\s*=\s*["']\s*([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)/i.exec(
    text,
  );
  if (vb) {
    const w = Number(vb[3]);
    const h = Number(vb[4]);
    if (w > 0 && h > 0) return { width: Math.round(w), height: Math.round(h) };
  }
  return { width: width ?? null, height: height ?? null };
}

function numAttr(text: string, name: string): number | null {
  const m = new RegExp(`\\b${name}\\s*=\\s*["']?\\s*([\\d.]+)`, "i").exec(text);
  if (!m) return null;
  const n = Number(m[1]);
  return n > 0 ? Math.round(n) : null;
}
