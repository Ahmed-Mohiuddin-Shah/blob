"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LiquidTabs } from "./liquid-tabs";
import { LibraryGrid } from "./library-grid";
import type { LibraryCardProps } from "./library-card";
import { PageTitle } from "./page-title";
import { SearchBar } from "./search-bar";
import { FAVORITE_SUBJECT } from "@/lib/favorites";
import { RATIO_BUCKETS } from "@/lib/ratio-bucket";

type ApiItem = {
  id: string;
  title: string;
  href: string;
  thumbUrl: string;
  ratioBucket: string;
  author: string;
  blobberHref: string | null;
  favourited?: boolean;
  inCollection?: boolean;
  likesCount?: number;
};

const RATIO_TABS = [
  { key: "", label: "All" },
  ...RATIO_BUCKETS.map((b) => ({
    key: b,
    label: b === "other" ? "Other" : b,
  })),
];

export function PostersLibrary({
  initialQ,
  initialRatio,
  signedIn,
  signInHref,
  initialItems,
  initialCursor,
}: {
  initialQ: string;
  initialRatio: string;
  signedIn: boolean;
  signInHref: string;
  initialItems: ApiItem[];
  initialCursor: string | null;
}) {
  const router = useRouter();
  const [q, setQ] = useState(initialQ);
  const [items, setItems] = useState(initialItems);
  const [cursor, setCursor] = useState(initialCursor);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadMoreRef = useRef<HTMLDivElement>(null);

  const fetchPage = useCallback(
    async (next: string | null, replace: boolean) => {
      const params = new URLSearchParams();
      if (initialQ) params.set("q", initialQ);
      if (initialRatio) params.set("ratio", initialRatio);
      if (next) params.set("cursor", next);
      const res = await fetch(`/api/posters?${params}`);
      if (!res.ok) throw new Error("Failed");
      const json = (await res.json()) as {
        items: ApiItem[];
        nextCursor: string | null;
      };
      setItems((prev) => (replace ? json.items : [...prev, ...json.items]));
      setCursor(json.nextCursor);
    },
    [initialQ, initialRatio],
  );

  useEffect(() => {
    const el = loadMoreRef.current;
    if (!el || !cursor) return;
    const obs = new IntersectionObserver((entries) => {
      if (!entries[0]?.isIntersecting || loadingMore) return;
      setLoadingMore(true);
      void fetchPage(cursor, false).finally(() => setLoadingMore(false));
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, [cursor, fetchPage, loadingMore]);

  const cards: LibraryCardProps[] = items.map((p) => ({
    id: p.id,
    title: p.title,
    href: p.href,
    thumbUrl: p.thumbUrl,
    author: p.author,
    blobberHref: p.blobberHref,
    favourited: p.favourited,
    inCollection: p.inCollection,
    signedIn,
    signInHref,
    showActions: true,
    subjectType: FAVORITE_SUBJECT.poster,
    likesCount: p.likesCount,
    ratio: p.ratioBucket === "other" ? "Other" : p.ratioBucket,
  }));

  return (
    <div className="mx-auto max-w-7xl px-5 pb-20 sm:px-8">
      <PageTitle title="Posters" lead="Wallpapers in the ratios people actually hang." />
      <SearchBar
        variant="library"
        value={q}
        onChange={setQ}
        onSubmit={(next) => {
          const params = new URLSearchParams();
          if (next.trim()) params.set("q", next.trim());
          if (initialRatio) params.set("ratio", initialRatio);
          const qs = params.toString();
          router.push(qs ? `/posters?${qs}` : "/posters");
        }}
        placeholder="Search posters"
      />
      <LiquidTabs
        id="poster-ratios"
        label="Ratio"
        className="mt-4"
        active={initialRatio}
        tabs={RATIO_TABS}
        onSelect={(key) => {
          const params = new URLSearchParams();
          if (initialQ) params.set("q", initialQ);
          if (key) params.set("ratio", key);
          const qs = params.toString();
          router.push(qs ? `/posters?${qs}` : "/posters");
        }}
      />
      <div className="mt-10">
        <LibraryGrid items={cards} empty="No posters yet." />
      </div>
      <div ref={loadMoreRef} className="h-8" />
    </div>
  );
}
