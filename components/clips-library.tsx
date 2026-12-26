"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LiquidTabs } from "./liquid-tabs";
import { LibraryGrid } from "./library-grid";
import type { LibraryCardProps } from "./library-card";
import { PageTitle } from "./page-title";
import { SearchBar } from "./search-bar";
import { CLIPS_BROWSE } from "@/lib/library";
import { FAVORITE_SUBJECT } from "@/lib/favorites";

type ApiItem = {
  id: string;
  kind: "clip" | "post";
  title: string;
  href: string;
  thumbUrl: string | null;
  author: string;
  blobberHref: string | null;
  favourited?: boolean;
  likesCount?: number;
};

export function ClipsLibrary({
  initialQ,
  initialKind,
  signedIn,
  signInHref,
  initialItems,
  initialCursor,
}: {
  initialQ: string;
  initialKind: string;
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
      if (initialKind && initialKind !== "all") params.set("kind", initialKind);
      if (next) params.set("cursor", next);
      const res = await fetch(`/api/clips?${params}`);
      if (!res.ok) throw new Error("Failed");
      const json = (await res.json()) as {
        items: ApiItem[];
        nextCursor: string | null;
      };
      setItems((prev) => (replace ? json.items : [...prev, ...json.items]));
      setCursor(json.nextCursor);
    },
    [initialQ, initialKind],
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
    signedIn,
    signInHref,
    showActions: true,
    subjectType:
      p.kind === "post" ? FAVORITE_SUBJECT.post : FAVORITE_SUBJECT.clip,
    likesCount: p.likesCount,
    kindLabel: p.kind === "post" ? "Post" : "Video",
  }));

  return (
    <div className="mx-auto max-w-7xl px-5 pb-20 sm:px-8">
      <PageTitle
        title="Clips"
        lead="Native-ratio videos and still posts, sitting in a grid."
      />
      <SearchBar
        variant="library"
        value={q}
        onChange={setQ}
        onSubmit={(next) => {
          const params = new URLSearchParams();
          if (next.trim()) params.set("q", next.trim());
          if (initialKind && initialKind !== "all") params.set("kind", initialKind);
          const qs = params.toString();
          router.push(qs ? `/clips?${qs}` : "/clips");
        }}
        placeholder="Search clips"
      />
      <LiquidTabs
        id="clips-kind"
        label="Kind"
        className="mt-4"
        active={initialKind || CLIPS_BROWSE.all}
        tabs={[
          { key: CLIPS_BROWSE.all, label: "All" },
          { key: CLIPS_BROWSE.videos, label: "Videos" },
          { key: CLIPS_BROWSE.posts, label: "Posts" },
        ]}
        onSelect={(key) => {
          const params = new URLSearchParams();
          if (initialQ) params.set("q", initialQ);
          if (key && key !== "all") params.set("kind", key);
          const qs = params.toString();
          router.push(qs ? `/clips?${qs}` : "/clips");
        }}
      />
      <div className="mt-10">
        <LibraryGrid items={cards} empty="No clips yet." />
      </div>
      <div ref={loadMoreRef} className="h-8" />
    </div>
  );
}
