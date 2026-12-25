"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { StickerGrid } from "./sticker-grid";
import type { StickerCardProps } from "./sticker-card";
import {
  LibrarySearch,
  LibrarySearchSentinel,
  useSearchDock,
} from "./library-search";
import type { CategoryPill } from "./category-pills";
import { PageTitle } from "./page-title";
import { StickerGridSkeleton } from "./skeleton";

type ApiItem = StickerCardProps & {
  id: string;
  favourited?: boolean;
  inCollection?: boolean;
};

function mapItems(
  items: ApiItem[],
  signedIn: boolean,
  signInHref?: string,
): StickerCardProps[] {
  return items.map((item) => ({
    ...item,
    stickerId: item.id,
    favourited: !!item.favourited,
    inCollection: !!item.inCollection,
    signedIn,
    signInHref,
    showActions: true,
  }));
}

export function StickersLibrary({
  categories,
  initialQ,
  initialCategory,
  signedIn = false,
  signInHref,
  initialItems,
  initialCursor = null,
}: {
  categories: CategoryPill[];
  initialQ: string;
  initialCategory: string;
  signedIn?: boolean;
  signInHref?: string;
  initialItems?: ApiItem[];
  initialCursor?: string | null;
}) {
  const sentinelRef = useRef<HTMLDivElement>(null);
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const docked = useSearchDock(sentinelRef);
  const hasInitial = initialItems != null;

  const [items, setItems] = useState<StickerCardProps[]>(() =>
    hasInitial ? mapItems(initialItems, signedIn, signInHref) : [],
  );
  const [cursor, setCursor] = useState<string | null>(() =>
    hasInitial ? initialCursor : null,
  );
  const [loading, setLoading] = useState(!hasInitial);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchPage = useCallback(
    async (nextCursor: string | null, replace: boolean) => {
      const params = new URLSearchParams();
      if (initialQ) params.set("q", initialQ);
      if (initialCategory) params.set("category", initialCategory);
      if (nextCursor) params.set("cursor", nextCursor);

      const res = await fetch(`/api/stickers?${params}`);
      if (!res.ok) throw new Error("Failed to load");
      const json = (await res.json()) as {
        items: ApiItem[];
        nextCursor: string | null;
      };
      const mapped = mapItems(json.items, signedIn, signInHref);
      setItems((prev) => (replace ? mapped : [...prev, ...mapped]));
      setCursor(json.nextCursor);
    },
    [initialQ, initialCategory, signedIn, signInHref],
  );

  // Parent remounts via key on q/category; only client-fetch when no SSR seed.
  useEffect(() => {
    if (hasInitial) return;
    setLoading(true);
    setError(null);
    fetchPage(null, true)
      .catch(() => setError("Could not load stickers"))
      .finally(() => setLoading(false));
  }, [fetchPage, hasInitial]);

  useEffect(() => {
    const el = loadMoreRef.current;
    if (!el || !cursor) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting || loadingMore) return;
        setLoadingMore(true);
        fetchPage(cursor, false)
          .catch(() => setError("Could not load more"))
          .finally(() => setLoadingMore(false));
      },
      { rootMargin: "200px" },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [cursor, fetchPage, loadingMore]);

  return (
    <>
      {docked ? (
        <div className="sticky top-20 z-30 border-b border-divider bg-background px-5 py-2 sm:px-8">
          <div className="mx-auto flex w-full max-w-7xl justify-center">
            <LibrarySearch
              categories={categories}
              initialQ={initialQ}
              initialCategory={initialCategory || undefined}
              docked
            />
          </div>
        </div>
      ) : null}

      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <PageTitle title="Stickers">
          <div className="mt-6">
            <LibrarySearch
              categories={categories}
              initialQ={initialQ}
              initialCategory={initialCategory || undefined}
              docked={false}
            />
          </div>
          <LibrarySearchSentinel sentinelRef={sentinelRef} />
        </PageTitle>

        {error ? (
          <p className="py-8 text-center text-sm text-danger" role="alert">
            {error}
          </p>
        ) : null}

        {loading ? (
          <StickerGridSkeleton />
        ) : (
          <StickerGrid items={items} />
        )}

        <div ref={loadMoreRef} className="h-8" aria-hidden />
        {loadingMore ? (
          <div className="pb-12">
            <StickerGridSkeleton count={6} />
          </div>
        ) : null}
      </div>
    </>
  );
}
