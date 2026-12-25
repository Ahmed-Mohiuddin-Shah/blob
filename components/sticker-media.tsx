"use client";

import { useState } from "react";
import { Volume2, VolumeX } from "lucide-react";

type Props = {
  src: string | null;
  alt: string;
  className?: string;
  video?: boolean;
  /** Above-fold: eager + high fetch priority. */
  priority?: boolean;
  /** Detail page: show unmute control when the mp4 has audio. Default muted. */
  soundToggle?: boolean;
  /** Small version, probably cached already. Shows until `src` has painted. */
  poster?: string | null;
};

/** The picture itself, whole. Sits on a blob, so it brings no background of its own. */
export function StickerMedia({
  src,
  alt,
  className = "",
  video,
  priority = false,
  soundToggle = false,
  poster = null,
}: Props) {
  // Track which src has painted — survives remount/cache where onLoad may not re-fire.
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [muted, setMuted] = useState(true);
  const loaded = !!src && loadedSrc === src;
  const failed = !!src && failedSrc === src;

  const noteLoaded = (el: HTMLImageElement | HTMLVideoElement | null) => {
    if (!src || !el) return;
    if (el instanceof HTMLImageElement) {
      if (el.complete && el.naturalWidth > 0) setLoadedSrc(src);
      return;
    }
    if (el.readyState >= 2) setLoadedSrc(src);
  };

  return (
    <span
      className={`relative block aspect-square overflow-hidden rounded-media ${className}`}
    >
      {poster && !loaded ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={poster}
          alt=""
          className="absolute inset-0 h-full w-full rounded-media object-contain"
        />
      ) : !loaded && !failed ? (
        <span
          className="pointer-events-none absolute inset-0 z-0 animate-pulse bg-badge/60"
          aria-hidden
        />
      ) : null}
      {src ? (
        video ? (
          <>
            <video
              key={src}
              ref={noteLoaded}
              src={src}
              muted={muted}
              playsInline
              loop
              autoPlay
              className={`absolute inset-0 z-10 h-full w-full rounded-media object-contain transition-opacity duration-300 ${loaded ? "opacity-100" : "opacity-0"}`}
              onLoadedData={() => setLoadedSrc(src)}
              onError={() => setFailedSrc(src)}
            />
            {soundToggle ? (
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                className="absolute bottom-2 right-2 z-20 flex h-11 w-11 items-center justify-center rounded-full bg-background text-foreground"
                aria-label={muted ? "Unmute" : "Mute"}
                title={muted ? "Unmute" : "Mute"}
              >
                {muted ? (
                  <VolumeX className="h-4 w-4" strokeWidth={1.75} aria-hidden />
                ) : (
                  <Volume2 className="h-4 w-4" strokeWidth={1.75} aria-hidden />
                )}
              </button>
            ) : null}
          </>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={src}
            ref={noteLoaded}
            src={src}
            alt={alt}
            loading={priority ? "eager" : "lazy"}
            decoding="async"
            fetchPriority={priority ? "high" : "auto"}
            className={`absolute inset-0 z-10 h-full w-full rounded-media object-contain transition-opacity duration-300 ${loaded ? "opacity-100" : "opacity-0"}`}
            onLoad={() => setLoadedSrc(src)}
            onError={() => setFailedSrc(src)}
          />
        )
      ) : null}
    </span>
  );
}
