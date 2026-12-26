"use client";

import { useMemo, useState, useTransition } from "react";
import { BusyButton } from "@/components/busy-button";
import { PrintPaper } from "@/components/print-paper";
import { HOME_CLIPS, HOME_POSTERS, HOME_SHEETS } from "@/lib/landing";

type Cat = { id: string; name: string; slug: string };
type StickerOpt = { id: string; title: string; slug: string };
type SheetOpt = { id: string; name: string; slug: string };

type Props = {
  initialFeaturedIds: string[];
  initialCategoryIds: string[];
  initialSheetIds: string[];
  initialPosterIds?: string[];
  initialClipIds?: string[];
  categories: Cat[];
  stickers: StickerOpt[];
  sheets: SheetOpt[];
  posters?: StickerOpt[];
  clips?: StickerOpt[];
};

export function LandingCmsForm({
  initialFeaturedIds,
  initialCategoryIds,
  initialSheetIds,
  initialPosterIds = [],
  initialClipIds = [],
  categories,
  stickers,
  sheets,
  posters = [],
  clips = [],
}: Props) {
  const [featuredIds, setFeaturedIds] = useState(initialFeaturedIds);
  const [categoryIds, setCategoryIds] = useState(initialCategoryIds);
  const [sheetIds, setSheetIds] = useState(initialSheetIds);
  const [posterIds, setPosterIds] = useState(initialPosterIds);
  const [clipIds, setClipIds] = useState(initialClipIds);
  const [stickerQ, setStickerQ] = useState("");
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const stickerById = useMemo(() => {
    const m = new Map(stickers.map((s) => [s.id, s]));
    return m;
  }, [stickers]);

  const filteredStickers = useMemo(() => {
    const q = stickerQ.trim().toLowerCase();
    if (!q) return stickers.slice(0, 40);
    return stickers
      .filter(
        (s) =>
          s.title.toLowerCase().includes(q) ||
          s.slug.toLowerCase().includes(q) ||
          s.id === q,
      )
      .slice(0, 40);
  }, [stickers, stickerQ]);

  function toggleFeatured(id: string) {
    setFeaturedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  function moveFeatured(id: string, dir: -1 | 1) {
    setFeaturedIds((prev) => {
      const i = prev.indexOf(id);
      if (i < 0) return prev;
      const j = i + dir;
      if (j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[i], next[j]] = [next[j]!, next[i]!];
      return next;
    });
  }

  function toggleCategory(id: string) {
    setCategoryIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  function moveCategory(id: string, dir: -1 | 1) {
    setCategoryIds((prev) => {
      const i = prev.indexOf(id);
      if (i < 0) return prev;
      const j = i + dir;
      if (j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[i], next[j]] = [next[j]!, next[i]!];
      return next;
    });
  }

  function save() {
    setMessage(null);
    setError(null);
    startTransition(async () => {
      try {
        const res = await fetch("/api/admin/landing", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            featuredStickerIds: featuredIds,
            categoryIds,
            featuredSheetIds: sheetIds,
            featuredPosterIds: posterIds,
            featuredClipIds: clipIds,
          }),
        });
        const data = (await res.json()) as { error?: string };
        if (!res.ok) throw new Error(data.error || "Save failed");
        setMessage("Landing config saved.");
      } catch (e) {
        setError(e instanceof Error ? e.message : "Save failed");
      }
    });
  }

  return (
    <div className="space-y-10">
      <section className="rounded-card bg-surface p-5 sm:p-6">
        <h2 className="text-sm font-semibold text-secondary">
          Featured stickers
        </h2>
        <p className="mt-1 text-sm text-secondary">
          Ordered list shown on the home page. Empty = latest public stickers.
        </p>

        {featuredIds.length ? (
          <ol className="mt-4 space-y-2">
            {featuredIds.map((id) => {
              const s = stickerById.get(id);
              return (
                <li
                  key={id}
                  className="flex flex-wrap items-center gap-2 rounded-field bg-background px-3 py-2 text-sm"
                >
                  <span className="min-w-0 flex-1 truncate font-medium">
                    {s?.title ?? `Sticker #${id}`}
                    {s ? (
                      <span className="ml-2 text-xs text-inactive">
                        /{s.slug}
                      </span>
                    ) : null}
                  </span>
                  <button
                    type="button"
                    className="rounded-full px-2 py-1 text-xs text-secondary hover:text-foreground"
                    onClick={() => moveFeatured(id, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="rounded-full px-2 py-1 text-xs text-secondary hover:text-foreground"
                    onClick={() => moveFeatured(id, 1)}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className="rounded-full px-2 py-1 text-xs text-pink-text"
                    onClick={() => toggleFeatured(id)}
                  >
                    Remove
                  </button>
                </li>
              );
            })}
          </ol>
        ) : (
          <p className="mt-4 text-sm text-inactive">Using auto latest stickers.</p>
        )}

        <label className="mt-4 block text-sm font-semibold text-secondary">
          Add sticker
          <input
            value={stickerQ}
            onChange={(e) => setStickerQ(e.target.value)}
            placeholder="Search title or slug…"
            className="mt-1 w-full rounded-field bg-background px-3 py-2 text-sm font-normal normal-case tracking-normal text-foreground outline-none"
          />
        </label>
        <ul className="mt-2 max-h-48 overflow-y-auto rounded-field bg-badge">
          {filteredStickers.map((s) => {
            const on = featuredIds.includes(s.id);
            return (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => toggleFeatured(s.id)}
                  className={`flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-surface ${
                    on ? "text-pink-text" : "text-secondary"
                  }`}
                >
                  <span className="truncate">{s.title}</span>
                  <span className="text-xs text-inactive">{on ? "✓" : "+"}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="rounded-card bg-surface p-5 sm:p-6">
        <h2 className="text-sm font-semibold text-secondary">
          Home categories
        </h2>
        <p className="mt-1 text-sm text-secondary">
          Ordered category cards on the home page. Empty = first 6 root
          categories by sort order.
        </p>

        {categoryIds.length ? (
          <ol className="mt-4 space-y-2">
            {categoryIds.map((id) => {
              const c = categories.find((x) => x.id === id);
              return (
                <li
                  key={id}
                  className="flex flex-wrap items-center gap-2 rounded-field bg-background px-3 py-2 text-sm"
                >
                  <span className="min-w-0 flex-1 font-medium">
                    {c?.name ?? `Category #${id}`}
                  </span>
                  <button
                    type="button"
                    className="rounded-full px-2 py-1 text-xs text-secondary hover:text-foreground"
                    onClick={() => moveCategory(id, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="rounded-full px-2 py-1 text-xs text-secondary hover:text-foreground"
                    onClick={() => moveCategory(id, 1)}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className="rounded-full px-2 py-1 text-xs text-pink-text"
                    onClick={() => toggleCategory(id)}
                  >
                    Remove
                  </button>
                </li>
              );
            })}
          </ol>
        ) : (
          <p className="mt-4 text-sm text-inactive">Using auto root categories.</p>
        )}

        <ul className="mt-4 grid gap-2 sm:grid-cols-2">
          {categories.map((c) => {
            const on = categoryIds.includes(c.id);
            return (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => toggleCategory(c.id)}
                  className={`flex w-full items-center justify-between rounded-field border px-3 py-2 text-sm ${
                    on
                      ? "border-accent-pink/40 bg-accent-gradient/10 text-pink-text"
                      : "border-divider text-secondary"
                  }`}
                >
                  {c.name}
                  <span className="text-xs">{on ? "✓" : "+"}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <HomeSheets sheets={sheets} chosen={sheetIds} onChange={setSheetIds} />

      <HomeIds
        title="Featured posters"
        emptyHint="Empty = latest public posters."
        cap={HOME_POSTERS}
        items={posters}
        chosen={posterIds}
        onChange={setPosterIds}
      />
      <HomeIds
        title="Featured clips"
        emptyHint="Empty = latest public clips and posts."
        cap={HOME_CLIPS}
        items={clips}
        chosen={clipIds}
        onChange={setClipIds}
      />

      <div className="flex flex-wrap items-center gap-3">
        <BusyButton
          type="button"
          busy={pending}
          onClick={save}
          className="btn btn-accent"
        >
          Save landing
        </BusyButton>
        {message ? <p className="text-sm text-secondary">{message}</p> : null}
        {error ? <p className="text-sm text-danger">{error}</p> : null}
      </div>
    </div>
  );
}

function HomeIds({
  title,
  emptyHint,
  cap,
  items,
  chosen,
  onChange,
}: {
  title: string;
  emptyHint: string;
  cap: number;
  items: StickerOpt[];
  chosen: string[];
  onChange: (ids: string[]) => void;
}) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const found = items
    .filter(
      (s) =>
        !q ||
        s.title.toLowerCase().includes(q) ||
        s.slug.toLowerCase().includes(q) ||
        s.id === q,
    )
    .slice(0, 40);
  const byId = new Map(items.map((s) => [s.id, s]));
  const full = chosen.length >= cap;

  return (
    <section className="rounded-card bg-surface p-5 sm:p-6">
      <h2 className="text-sm font-semibold text-secondary">{title}</h2>
      <p className="mt-1 text-sm text-secondary">
        Up to {cap} ordered items on the home page. {emptyHint}
      </p>
      {chosen.length ? (
        <ol className="mt-4 space-y-2">
          {chosen.map((id) => {
            const s = byId.get(id);
            return (
              <li
                key={id}
                className="flex flex-wrap items-center gap-2 rounded-field bg-background px-3 py-2 text-sm"
              >
                <span className="min-w-0 flex-1 truncate font-medium">
                  {s?.title ?? `#${id}`}
                </span>
                <button
                  type="button"
                  className="min-h-11 rounded-full px-2 text-xs text-pink-text"
                  onClick={() => onChange(chosen.filter((x) => x !== id))}
                >
                  Remove
                </button>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="mt-4 text-sm text-inactive">{emptyHint}</p>
      )}
      <label className="mt-4 block text-sm font-semibold text-secondary">
        Add
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search title or slug…"
          className="mt-1 w-full rounded-field bg-background px-3 py-2 text-sm font-normal normal-case tracking-normal text-foreground outline-none"
        />
      </label>
      <ul className="mt-2 max-h-48 overflow-y-auto rounded-field bg-badge">
        {found.map((s) => {
          const on = chosen.includes(s.id);
          return (
            <li key={s.id}>
              <button
                type="button"
                disabled={full && !on}
                onClick={() =>
                  onChange(on ? chosen.filter((x) => x !== s.id) : [...chosen, s.id])
                }
                className={`flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-surface disabled:opacity-50 ${
                  on ? "text-pink-text" : "text-secondary"
                }`}
              >
                <span className="truncate">{s.title}</span>
                <span className="text-xs text-inactive">{on ? "✓" : "+"}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The two sheets in "Your sticker sheet problem is solved". */
function HomeSheets({
  sheets,
  chosen,
  onChange,
}: {
  sheets: SheetOpt[];
  chosen: string[];
  onChange: (ids: string[]) => void;
}) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const found = sheets
    .filter(
      (s) =>
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.slug.toLowerCase().includes(q) ||
        s.id === q,
    )
    .slice(0, 40);
  const full = chosen.length >= HOME_SHEETS;

  return (
    <section className="rounded-card bg-surface p-5 sm:p-6">
      <h2 className="text-sm font-semibold text-secondary">Home sheets</h2>
      <p className="mt-1 text-sm text-secondary">
        The two sheets in the prints section of the home page. The first one
        lies in front. The latest sheets fill any place you leave free.
      </p>

      {chosen.length ? (
        <ol className="mt-4 flex flex-wrap gap-4">
          {chosen.map((id, i) => {
            const name = sheets.find((s) => s.id === id)?.name ?? `Sheet #${id}`;
            return (
              <li key={id} className="w-36 text-sm">
                <PrintPaper src={`/api/sheets/${id}/media/png`} />
                <p className="mt-3 truncate font-medium" title={name}>
                  {name}
                </p>
                <p className="text-xs text-secondary">
                  {i === 0 ? "In front" : "Behind"}
                </p>
                <button
                  type="button"
                  className="-ml-2 mt-1 min-h-11 rounded-full px-2 text-xs text-pink-text"
                  aria-label={`Remove ${name}`}
                  onClick={() => onChange(chosen.filter((x) => x !== id))}
                >
                  Remove
                </button>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="mt-4 text-sm text-inactive">Using the latest sheets.</p>
      )}
      {full ? (
        <button
          type="button"
          className="btn mt-2 bg-badge"
          onClick={() => onChange([...chosen].reverse())}
        >
          Swap front and back
        </button>
      ) : null}

      <label className="mt-4 block text-sm font-semibold text-secondary">
        Add sheet
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search name or slug…"
          className="mt-1 w-full rounded-field bg-background px-3 py-2 text-sm font-normal normal-case tracking-normal text-foreground outline-none"
        />
      </label>
      {full ? (
        <p className="mt-2 text-sm text-secondary">
          Both places are taken. Remove one to choose another.
        </p>
      ) : null}
      <ul className="mt-2 max-h-48 overflow-y-auto rounded-field bg-badge">
        {found.map((s) => {
          const on = chosen.includes(s.id);
          return (
            <li key={s.id}>
              <button
                type="button"
                aria-pressed={on}
                disabled={full && !on}
                onClick={() =>
                  onChange(
                    on ? chosen.filter((x) => x !== s.id) : [...chosen, s.id],
                  )
                }
                className={`flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-surface disabled:opacity-50 ${
                  on ? "text-pink-text" : "text-secondary"
                }`}
              >
                <span className="truncate">{s.name}</span>
                <span className="text-xs text-inactive">{on ? "✓" : "+"}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {found.length === 0 ? (
        <p className="mt-2 text-sm text-inactive">No sheets found.</p>
      ) : null}
    </section>
  );
}
