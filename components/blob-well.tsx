import type { ReactNode } from "react";
import { blobShape } from "@/lib/blob-shape";
import { StickerMedia } from "./sticker-media";

/** A picture sitting on its blob. Fills its square parent. */
export function BlobWell({
  id,
  shape,
  children,
  className = "",
}: {
  /** Picks the outline. */
  id?: string;
  shape?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span className={`relative block aspect-square w-full ${className}`}>
      <span
        className={`blob-morph absolute inset-0 overflow-hidden bg-surface ${shape ?? blobShape(id ?? "")}`}
        aria-hidden
      >
        <span className="absolute inset-0 bg-accent-gradient opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
      </span>
      <span className="absolute inset-[9%] block">{children}</span>
    </span>
  );
}

/** A sticker on its blob, the same in the grid, on its page and while loading. */
export function StickerWell({
  id,
  shape,
  ...media
}: {
  id?: string;
  shape?: string;
  src: string | null;
  alt: string;
  video?: boolean;
  priority?: boolean;
  soundToggle?: boolean;
  poster?: string | null;
}) {
  return (
    <BlobWell id={id} shape={shape}>
      <StickerMedia {...media} className="h-full w-full" />
    </BlobWell>
  );
}
