"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Skeleton } from "./skeleton";
import { blobShape } from "@/lib/blob-shape";
import { StickerWell } from "./blob-well";
import { MorphSource } from "./morph";

type PreviewSticker = {
  id: string;
  title: string;
  href: string;
  thumbUrl: string | null;
};

type BlobberRow = {
  id: string;
  displayName: string;
  description: string | null;
  href: string;
  stickers: PreviewSticker[];
};

export function BlobbersDirectory({ initialQ }: { initialQ: string }) {
  const [q, setQ] = useState(initialQ);
  const [items, setItems] = useState<BlobberRow[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const loadMoreRef = useRef<HTMLDivElement>(null);

  const fetchPage = useCallback(
    async (nextCursor: string | null, replace: boolean, query: string) => {
      const params = new URLSearchParams();
      if (query) params.set("q", query);
      if (nextCursor) params.set("cursor", nextCursor);
      const res = await fetch(`/api/blobbers?${params}`);
      if (!res.ok) throw new Error("Failed");
      const json = (await res.json()) as {
        items: BlobberRow[];
        nextCursor: string | null;
      };
      setItems((prev) => (replace ? json.items : [...prev, ...json.items]));
      setCursor(json.nextCursor);
    },
    [],
  );

  useEffect(() => {
    setLoading(true);
    fetchPage(null, true, q)
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  }, [fetchPage, q]);

  useEffect(() => {
    const el = loadMoreRef.current;
    if (!el || !cursor) return;
    const obs = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting) {
        void fetchPage(cursor, false, q);
      }
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, [cursor, fetchPage, q]);

  return (
    <div>
      <form
        className="mb-10"
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          setQ(String(fd.get("q") ?? "").trim());
        }}
      >
        <input
          name="q"
          defaultValue={initialQ}
          placeholder="Search Blobbers…"
          className="w-full max-w-md rounded-full bg-surface px-5 py-3 text-sm outline-none"
        />
      </form>

      {loading ? (
        <div className="space-y-14" aria-busy="true" aria-label="Loading">
          {Array.from({ length: 3 }, (_, i) => (
            <section key={i}>
              <Skeleton height={12} width={72} borderRadius="0.5rem" />
              <Skeleton className="mt-2" height={28} width="40%" borderRadius="0.5rem" />
              <div className="mt-4 flex gap-3">
                {Array.from({ length: 4 }, (_, j) => (
                  <Skeleton
                    key={j}
                    width={112}
                    height={112}
                    borderRadius="1.5rem"
                    containerClassName="leading-none"
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : items.length === 0 ? (
        <p className="text-sm text-secondary">No Blobbers found.</p>
      ) : (
        <div className="space-y-14">
          {items.map((b) => (
            <section key={b.id}>
              <Link href={b.href} className="block w-fit max-w-full hover:text-pink-text">
                <h2 className="truncate pb-[0.1em] text-[clamp(2.25rem,5vw,4rem)] font-light leading-none tracking-[-0.035em]">
                  {b.displayName}
                </h2>
              </Link>
              {b.description ? (
                <p className="mt-1 line-clamp-2 max-w-2xl text-sm leading-6 text-secondary">
                  {b.description}
                </p>
              ) : null}
              <div className="-mx-5 mt-4 flex items-center gap-4 overflow-x-auto px-5 pb-2 [scrollbar-width:none] sm:-mx-8 sm:gap-5 sm:px-8">
                {b.stickers.map((s) => (
                  <MorphSource
                    key={s.id}
                    name={`sticker-${s.href.split("/").pop()}`}
                    place={`blobber-${b.id}`}
                    src={s.thumbUrl}
                    title={s.title}
                    shape={blobShape(s.id)}
                    className="group w-32 shrink-0 sm:w-40"
                  >
                    <Link href={s.href} aria-label={s.title} className="block">
                      <StickerWell id={s.id} src={s.thumbUrl} alt="" />
                    </Link>
                  </MorphSource>
                ))}
                <Link href={b.href} className="btn btn-quiet shrink-0">
                  View all
                </Link>
              </div>
            </section>
          ))}
          <div ref={loadMoreRef} className="h-8" />
        </div>
      )}
    </div>
  );
}
