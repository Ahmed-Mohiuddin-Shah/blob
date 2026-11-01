import type { ReactNode } from "react";

/**
 * Tiny markup for legal copy: **bold**, *italic*.
 * No nested/overlapping markers — keep paragraphs simple.
 */
export function LegalRichText({
  text,
  strongClassName = "font-semibold text-foreground",
}: {
  text: string;
  strongClassName?: string;
}): ReactNode {
  const nodes: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let key = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) nodes.push(text.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith("**")) {
      nodes.push(
        <strong key={key++} className={strongClassName}>
          {tok.slice(2, -2)}
        </strong>,
      );
    } else {
      nodes.push(<em key={key++}>{tok.slice(1, -1)}</em>);
    }
    last = m.index + tok.length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes.length === 1 ? nodes[0] : <>{nodes}</>;
}
