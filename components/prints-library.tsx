"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { SearchBar } from "@/components/search-bar";
import { LiquidTabs } from "./liquid-tabs";
import { MorphSource } from "./morph";
import { PrintPaper } from "./print-paper";
import { AddToCollectionButton } from "./add-to-collection-button";
import { FavouriteButton } from "./favourite-button";
import { LibrarySearchSentinel, useSearchDock } from "./library-search";
import { PrintGridSkeleton } from "./skeleton";
import { COLLECTION_ITEM } from "@/lib/collections";
import { FAVORITE_SUBJECT } from "@/lib/favorites";

type SheetItem = {
  id: string;
  name: string;
  slug: string;
  href: string;
  previewUrl: string | null;
  author?: string;
  favourited?: boolean;
  inCollection?: boolean;
  stickerCount?: number;
  status?: string;
};

type PackItem = {
  id: string;
  name: string;
  slug: string;
  href: string;
  previewUrl: string | null;
  author?: string;
  favourited?: boolean;
  inCollection?: boolean;
  sheetCount?: number;
  status?: string;
};

export function PrintsLibrary({
  signedIn = false,
  signInHref = "/auth/login",
  mine = false,
  initialQ = "",
  /** When false, skip sticky dock + URL search (e.g. profile/prints). */
  searchable = true,
}: {
  signedIn?: boolean;
  signInHref?: string;
  /** Show the signed-in user's sheets/packs (all statuses). */
  mine?: boolean;
  initialQ?: string;
  searchable?: boolean;
}) {
  const router = useRouter();
  const sentinelRef = useRef<HTMLDivElement>(null);
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const docked = useSearchDock(sentinelRef);
  const [q, setQ] = useState(initialQ);
  const [tab, setTab] = useState<"sheets" | "packs">("sheets");
  const [sheets, setSheets] = useState<SheetItem[]>([]);
  const [packs, setPacks] = useState<PackItem[]>([]);
  const [sheetCursor, setSheetCursor] = useState<string | null>(null);
  const [packCursor, setPackCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const loadSheets = useCallback(
    async (cursor: string | null, replace: boolean, query: string) => {
      const params = new URLSearchParams();
      if (cursor) params.set("cursor", cursor);
      if (mine) params.set("mine", "1");
      if (query) params.set("q", query);
      const res = await fetch(`/api/sheets?${params}`);
      if (!res.ok) throw new Error("fail");
      const json = (await res.json()) as {
        items: SheetItem[];
        nextCursor: string | null;
      };
      setSheets((prev) => (replace ? json.items : [...prev, ...json.items]));
      setSheetCursor(json.nextCursor);
    },
    [mine],
  );

  const loadPacks = useCallback(
    async (cursor: string | null, replace: boolean, query: string) => {
      const params = new URLSearchParams();
      if (cursor) params.set("cursor", cursor);
      if (mine) params.set("mine", "1");
      if (query) params.set("q", query);
      const res = await fetch(`/api/packs?${params}`);
      if (!res.ok) throw new Error("fail");
      const json = (await res.json()) as {
        items: PackItem[];
        nextCursor: string | null;
      };
      setPacks((prev) => (replace ? json.items : [...prev, ...json.items]));
      setPackCursor(json.nextCursor);
    },
    [mine],
  );

  useEffect(() => {
    setQ(initialQ);
    setLoading(true);
    Promise.all([
      loadSheets(null, true, initialQ),
      loadPacks(null, true, initialQ),
    ])
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [loadSheets, loadPacks, initialQ]);

  const cursor = tab === "sheets" ? sheetCursor : packCursor;

  useEffect(() => {
    const el = loadMoreRef.current;
    if (!el || !cursor) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting || loadingMore) return;
        setLoadingMore(true);
        const p =
          tab === "sheets"
            ? loadSheets(cursor, false, initialQ)
            : loadPacks(cursor, false, initialQ);
        p.catch(() => {}).finally(() => setLoadingMore(false));
      },
      { rootMargin: "200px" },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [cursor, loadPacks, loadSheets, loadingMore, tab, initialQ]);

  function submit(nextQ: string) {
    if (!searchable || mine) {
      setLoading(true);
      Promise.all([
        loadSheets(null, true, nextQ.trim()),
        loadPacks(null, true, nextQ.trim()),
      ])
        .catch(() => {})
        .finally(() => setLoading(false));
      return;
    }
    const params = new URLSearchParams();
    if (nextQ.trim()) params.set("q", nextQ.trim());
    const qs = params.toString();
    router.push(qs ? `/prints?${qs}` : "/prints");
  }

  const searchForm = (dockedMode: boolean) => (
    <SearchBar
      variant="library"
      value={q}
      onChange={setQ}
      onSubmit={submit}
      showCamera={searchable && !mine}
      hideSubmit={dockedMode}
      placeholder="Search sheets and packs…"
      className={dockedMode ? "w-full max-w-md" : "w-full max-w-2xl"}
    />
  );

  const items = tab === "sheets" ? sheets : packs;

  return (
    <div>
      {searchable && docked ? (
        <div className="sticky top-20 z-30 -mx-5 mb-4 border-b border-divider bg-background px-5 py-2 sm:-mx-8 sm:px-8">
          <div className="flex w-full justify-center">{searchForm(true)}</div>
        </div>
      ) : null}

      {searchable ? (
        <div className="mb-6">
          {searchForm(false)}
          <LibrarySearchSentinel sentinelRef={sentinelRef} />
        </div>
      ) : null}

      <LiquidTabs
        id="prints"
        label="Kind of print"
        active={tab}
        onSelect={(t) => setTab(t as typeof tab)}
        tabs={[
          { key: "sheets", label: "Sheets" },
          { key: "packs", label: "Packs" },
        ]}
      />

      {loading ? (
        <PrintGridSkeleton />
      ) : items.length === 0 ? (
        <p className="mt-10 text-center text-sm text-secondary">
          No {tab} yet.
        </p>
      ) : (
        <div className="mt-8 grid grid-cols-2 gap-x-5 gap-y-8 sm:grid-cols-3 sm:gap-x-8 lg:grid-cols-4">
          {tab === "sheets"
            ? sheets.map((s) => (
                <PrintCard
                  key={s.id}
                  href={s.href}
                  title={s.name}
                  previewUrl={s.previewUrl}
                  meta={
                    s.stickerCount != null
                      ? `${s.stickerCount} stickers`
                      : s.author
                  }
                  status={mine ? s.status : undefined}
                  subjectType={FAVORITE_SUBJECT.stickerSheet}
                  collectionType={COLLECTION_ITEM.stickerSheet}
                  subjectId={s.id}
                  favourited={!!s.favourited}
                  inCollection={!!s.inCollection}
                  signedIn={signedIn}
                  signInHref={signInHref}
                />
              ))
            : packs.map((p) => (
                <PrintCard
                  key={p.id}
                  href={p.href}
                  title={p.name}
                  previewUrl={p.previewUrl}
                  meta={
                    p.sheetCount != null
                      ? `${p.sheetCount} sheets`
                      : p.author
                  }
                  status={mine ? p.status : undefined}
                  subjectType={FAVORITE_SUBJECT.stickerPack}
                  collectionType={COLLECTION_ITEM.stickerPack}
                  subjectId={p.id}
                  favourited={!!p.favourited}
                  inCollection={!!p.inCollection}
                  signedIn={signedIn}
                  signInHref={signInHref}
                />
              ))}
        </div>
      )}
      <div ref={loadMoreRef} className="h-8" aria-hidden />
    </div>
  );
}

function PrintCard({
  href,
  title,
  previewUrl,
  meta,
  status,
  subjectType,
  collectionType,
  subjectId,
  favourited,
  inCollection,
  signedIn,
  signInHref,
}: {
  href: string;
  title: string;
  previewUrl: string | null;
  meta?: string;
  status?: string;
  subjectType:
    | typeof FAVORITE_SUBJECT.stickerSheet
    | typeof FAVORITE_SUBJECT.stickerPack;
  collectionType:
    | typeof COLLECTION_ITEM.stickerSheet
    | typeof COLLECTION_ITEM.stickerPack;
  subjectId: string;
  favourited: boolean;
  inCollection: boolean;
  signedIn: boolean;
  signInHref: string;
}) {
  return (
    <article className="group">
      <div className="relative">
        <MorphSource
          name={`print-${subjectType}-${subjectId}`}
          src={previewUrl}
          title={title}
          shape="blob-a"
        >
          <Link href={href} className="block" aria-label={title}>
            <PrintPaper
              src={previewUrl}
              note={status && status !== "ready" ? status : undefined}
            />
          </Link>
        </MorphSource>
        <div className="absolute bottom-2 right-2 z-10 flex flex-col gap-1.5">
          {!status || status === "ready" ? (
            <AddToCollectionButton
              subjectType={collectionType}
              subjectId={subjectId}
              initialInCollection={inCollection}
              signedIn={signedIn}
              signInHref={signInHref}
              variant="icon"
            />
          ) : null}
          <FavouriteButton
            subjectType={subjectType}
            subjectId={subjectId}
            initialFavourited={favourited}
            signedIn={signedIn}
            signInHref={signInHref}
            variant="icon"
          />
        </div>
      </div>
      <div className="px-1 pt-4">
        <Link
          href={href}
          className="block truncate text-sm font-semibold hover:text-pink-text"
        >
          {title}
        </Link>
        {meta ? <p className="mt-0.5 text-xs text-secondary">{meta}</p> : null}
      </div>
    </article>
  );
}
