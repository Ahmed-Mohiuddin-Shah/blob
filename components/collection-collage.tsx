"use client";

import { Layers } from "lucide-react";
import { useMemo } from "react";
import { blobShape } from "@/lib/blob-shape";

type Props = {
  urls: string[];
  seed: string;
  alt: string;
};

/** Seeded shuffle so SSR + client match. */
function shuffleSeeded(urls: string[], seed: string): string[] {
  const out = urls.slice(0, 5);
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  for (let i = out.length - 1; i > 0; i--) {
    h = Math.imul(h ^ (h >>> 15), h | 1);
    h ^= h + Math.imul(h ^ (h >>> 7), h | 61);
    const j = Math.floor(((h >>> 0) / 4294967296) * (i + 1));
    const tmp = out[i]!;
    out[i] = out[j]!;
    out[j] = tmp;
  }
  return out;
}

/** Where each picture lies in the pile: left, top, size (%) and turn. The first one is on top. */
const PILE = [
  [28, 25, 50, 3],
  [6, 8, 48, -9],
  [46, 6, 46, 8],
  [48, 47, 44, -6],
  [7, 48, 44, 7],
] as const;

/** Up to five stickers in a loose pile on the collection's blob. */
export function CollectionCollage({ urls, seed, alt }: Props) {
  const tiles = useMemo(() => shuffleSeeded(urls, seed), [urls, seed]);

  return (
    <span className="relative block aspect-square w-full">
      <span
        className={`blob-morph absolute inset-0 overflow-hidden bg-surface ${blobShape(seed)}`}
        aria-hidden
      >
        <span className="absolute inset-0 bg-accent-gradient opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
      </span>
      {tiles.length === 0 ? (
        <span className="absolute inset-0 flex items-center justify-center text-secondary">
          <Layers className="h-9 w-9" strokeWidth={1.5} aria-hidden />
        </span>
      ) : (
        tiles.map((src, i) => {
          const [left, top, size, turn] =
            tiles.length === 1 ? ([14, 14, 72, 0] as const) : PILE[i]!;
          return (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={`${src}-${i}`}
              src={src}
              alt={i === 0 ? alt : ""}
              loading="lazy"
              decoding="async"
              className="absolute rounded-[14%] object-contain"
              style={{
                left: `${left}%`,
                top: `${top}%`,
                width: `${size}%`,
                height: `${size}%`,
                rotate: `${turn}deg`,
                zIndex: tiles.length - i,
              }}
            />
          );
        })
      )}
    </span>
  );
}
