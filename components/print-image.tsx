"use client";

import { useState } from "react";

/** A print's picture. Says so when it can't be loaded, instead of a broken image. */
export function PrintImage({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <span className="absolute inset-0 flex items-center justify-center p-4 text-center text-sm font-semibold text-[#595959]">
        Preview unavailable
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      // It may have failed before React was listening.
      ref={(img) => {
        if (img?.complete && img.naturalWidth === 0) setFailed(true);
      }}
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className="absolute inset-0 h-full w-full object-contain p-2"
    />
  );
}
