"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  useEffect,
  useMemo,
  useState,
  useTransition,
  type Dispatch,
  type SetStateAction,
} from "react";
import { AgentSuggestions } from "@/components/agent-suggestions";
import { MeiliTypeahead, SuggestionChip } from "@/components/meili-typeahead";
import type { ProposedAction } from "@/lib/search/agent-types";
import { BlobWell } from "@/components/blob-well";
import { LiquidTabs } from "@/components/liquid-tabs";
import { SearchBar } from "@/components/search-bar";
import {
  ThoughtLine,
  type ThoughtStep,
} from "@/components/thought-line";
import {
  allowedSearchModes,
  defaultSearchMode,
  normalizeSearchUiMode,
  type CapabilityUser,
  type SearchUiMode,
} from "@/lib/capabilities";
import { SEARCH_PAGE_SIZE, SEARCH_SCOPE, type SearchScope } from "@/lib/library";
import {
  fileToSearchMedia,
  takeImageHandoff,
  type ImageHandoff,
} from "@/lib/search/image-handoff";
import { runSearchOverWs } from "@/lib/search/search-ws-client";
import { signInUrl } from "@/lib/auth-urls";

type Hit = {
  index: string;
  id: string;
  slug?: string;
  title?: string;
  name?: string;
  displayName?: string;
  kind?: string;
  previewUrl?: string;
};

type Suggestion = { id: string; slug?: string; title?: string; type?: string };

type AgentPlan = { q: string; mode: string; filter: string };

type Props = {
  initialQ?: string;
  initialMode?: string;
  /** null = guest */
  capUser?: CapabilityUser | null;
};

const MODES = [
  { id: "hybrid" as const, label: "Hybrid" },
  { id: "keywords" as const, label: "Keywords" },
  { id: "semantic" as const, label: "Semantic" },
  { id: "visual" as const, label: "Visual" },
  { id: "agent" as const, label: "Agent" },
];

const SEARCH_TABS: { key: SearchScope; label: string }[] = [
  { key: SEARCH_SCOPE.all, label: "All" },
  { key: SEARCH_SCOPE.stickers, label: "Stickers" },
  { key: SEARCH_SCOPE.posters, label: "Posters" },
  { key: SEARCH_SCOPE.clips, label: "Clips" },
  { key: SEARCH_SCOPE.collections, label: "Collections" },
  { key: SEARCH_SCOPE.prints, label: "Prints" },
  { key: SEARCH_SCOPE.blobbers, label: "Blobbers" },
];

function parseScope(raw: string | null): SearchScope {
  return SEARCH_TABS.some((t) => t.key === raw) ? (raw as SearchScope) : SEARCH_SCOPE.all;
}

function hrefFor(hit: Hit): string {
  if (hit.index === "stickers" && hit.slug) return `/stickers/${hit.slug}`;
  if (hit.index === "posters" && hit.slug) return `/posters/${hit.slug}`;
  if (hit.index === "clips" && hit.slug) {
    return hit.kind === "post" || hit.id.startsWith("post-")
      ? `/posts/${hit.slug}`
      : `/clips/${hit.slug}`;
  }
  if (hit.index === "collections" && hit.slug) return `/collections/${hit.slug}`;
  if (hit.index === "prints" && hit.slug) {
    return hit.kind === "pack"
      ? `/prints/packs/${hit.slug}`
      : `/prints/sheets/${hit.slug}`;
  }
  if (hit.index === "blobbers") {
    return hit.slug ? `/blobbers/${hit.slug}` : `/blobbers/id/${hit.id}`;
  }
  return "/search";
}

function labelFor(hit: Hit): string {
  return hit.title || hit.name || hit.displayName || hit.id;
}

async function parseJsonResponse(res: Response): Promise<Record<string, unknown>> {
  const text = await res.text();
  if (!text) {
    throw new Error(
      res.ok ? "Empty response" : `Search failed (${res.status})`,
    );
  }
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error(`Search failed (${res.status})`);
  }
}

function previewUrlFor(media: ImageHandoff): string {
  if (media.mime.startsWith("video/")) {
    try {
      const bin = atob(media.data);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return URL.createObjectURL(new Blob([bytes], { type: media.mime }));
    } catch {
      /* fall through */
    }
  }
  return `data:${media.mime};base64,${media.data}`;
}

function seedSteps(mode: string): ThoughtStep[] {
  if (mode === "agent") {
    return [{ label: "waking the search gremlin…", done: false }];
  }
  if (mode === "visual" || mode === "visual+text") {
    return [{ label: "warming…", done: false }];
  }
  if (mode === "semantic") {
    return [
      { label: "turning words into vibes…", done: false },
      { label: "hunting by meaning…", done: false },
    ];
  }
  if (mode === "hybrid") {
    return [
      { label: "keywords + vibes mashup…", done: false },
      { label: "scouring the shelves…", done: false },
    ];
  }
  return [
    { label: "literal keyword dig…", done: false },
    { label: "scouring the shelves…", done: false },
  ];
}

function clampMode(
  requested: string | undefined,
  allowed: Set<SearchUiMode>,
  fallback: SearchUiMode,
): SearchUiMode {
  const norm = normalizeSearchUiMode(requested);
  if (norm && allowed.has(norm as SearchUiMode)) {
    return norm as SearchUiMode;
  }
  return fallback;
}

function pushLiveStep(
  setSteps: Dispatch<SetStateAction<ThoughtStep[]>>,
  label: string,
) {
  setSteps((prev) => {
    const donePrev = prev.map((s) => ({ ...s, done: true }));
    return [...donePrev, { label, done: false }];
  });
}

export function SiteSearch({
  initialQ = "",
  initialMode,
  capUser = null,
}: Props) {
  const router = useRouter();
  const params = useSearchParams();
  const allowed = useMemo(() => allowedSearchModes(capUser), [capUser]);
  const fallback = defaultSearchMode(capUser);
  const [q, setQ] = useState(initialQ || params.get("q") || "");
  const [mode, setMode] = useState<SearchUiMode>(() =>
    clampMode(initialMode || params.get("mode") || undefined, allowed, fallback),
  );
  const [scope, setScope] = useState<SearchScope>(() =>
    parseScope(params.get("scope")),
  );
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const [hits, setHits] = useState<Hit[]>([]);
  const [facets, setFacets] = useState<Record<string, Record<string, number>>>({});
  const [engine, setEngine] = useState<string>("");
  const [answer, setAnswer] = useState<{
    message: string;
    actions: ProposedAction[];
    supportNote: boolean;
  } | null>(null);
  const [suggestions, setSuggestions] = useState<
    Suggestion[]
  >([]);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageMedia, setImageMedia] = useState<ImageHandoff | null>(null);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [steps, setSteps] = useState<ThoughtStep[]>([]);
  const [thoughtLabel, setThoughtLabel] = useState("Searching…");
  const [doneLabel, setDoneLabel] = useState("Thought for");
  const [thoughtFailed, setThoughtFailed] = useState(false);
  const [showThought, setShowThought] = useState(false);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [endedAt, setEndedAt] = useState<number | null>(null);

  const canVisual = allowed.has("visual");
  const canAgent = allowed.has("agent");
  const lockedModes = MODES.filter((m) => !allowed.has(m.id));

  useEffect(() => {
    if (!q.trim() || q.trim().length < 2) {
      setSuggestions([]);
      return;
    }
    const t = setTimeout(() => {
      void fetch(`/api/search?suggest=1&q=${encodeURIComponent(q)}`)
        .then((r) => parseJsonResponse(r))
        .then((d) =>
          setSuggestions(
            (d.suggestions as Suggestion[]) ??
              [],
          ),
        )
        .catch(() => setSuggestions([]));
    }, 200);
    return () => clearTimeout(t);
  }, [q]);

  function beginThought(nextMode: string, sameQuery = false) {
    // Load more and the result tabs keep the helpline link on the page.
    setAnswer((prev) =>
      sameQuery && prev?.supportNote
        ? { message: "", actions: [], supportNote: true }
        : null,
    );
    setStartedAt(performance.now());
    setEndedAt(null);
    setShowThought(true);
    setThoughtFailed(false);
    setThoughtLabel(
      nextMode === "agent"
        ? "agent is plotting…"
        : nextMode === "visual" || nextMode === "visual+text"
          ? "eyeing your upload…"
          : "searching…",
    );
    setDoneLabel("Thought for");
    setSteps(seedSteps(nextMode));
  }

  function finishThought(opts: {
    nextMode: string;
    engineName: string;
    plan?: AgentPlan | null;
    hitCount: number;
    fallback?: boolean;
  }) {
    setEndedAt(performance.now());
    const eng = opts.engineName || "search";
    const prismaFallback = eng === "prisma";
    const failed = Boolean(opts.fallback || prismaFallback);
    setThoughtFailed(failed);
    const provenance = [
      opts.nextMode,
      prismaFallback ? "filing-cabinet" : eng,
      `${opts.hitCount} find${opts.hitCount === 1 ? "" : "s"}`,
    ].join(" · ");
    setDoneLabel(
      failed
        ? `Wobbly but done · ${provenance}`
        : `Done · ${provenance}`,
    );
    setSteps((prev) => {
      const base = prev.map((s) => ({ ...s, done: true }));
      const extra: ThoughtStep[] = [];
      if (prismaFallback) {
        extra.push({
          label: "Meili napped — dug through the filing cabinet instead",
          done: true,
          failed: true,
        });
      }
      if (opts.plan) {
        extra.push(
          { label: `hunting “${opts.plan.q}”`, done: true },
          { label: `mode: ${opts.plan.mode}`, done: true },
        );
        if (opts.plan.filter) {
          extra.push({ label: `filter: ${opts.plan.filter}`, done: true });
        }
      }
      extra.push({ label: provenance, done: true, failed });
      return [...base, ...extra];
    });
  }

  function applyResult(data: {
    hits?: unknown;
    facetDistribution?: unknown;
    engine?: unknown;
    nextOffset?: unknown;
  }, engineFallback = "") {
    setHits((data.hits as Hit[]) ?? []);
    setNextOffset(
      typeof data.nextOffset === "number" ? data.nextOffset : null,
    );
    setFacets(
      (data.facetDistribution as Record<string, Record<string, number>>) ?? {},
    );
    setEngine(String(data.engine ?? engineFallback));
  }

  async function withColdRetry<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const cold =
        /502|503|bad.?gateway|cold|ECONNRESET|connection closed|WebSocket/i.test(
          msg,
        );
      if (!cold) throw e;
      pushLiveStep(setSteps, "model was cold — trying once more…");
      return await fn();
    }
  }

  function runWsSearch(
    wsMode: "visual" | "agent",
    nextQ: string,
    media: ImageHandoff | null,
  ) {
    const url = new URLSearchParams();
    if (nextQ) url.set("q", nextQ);
    url.set("mode", wsMode === "agent" && media && !nextQ.trim() ? "visual" : wsMode);
    router.replace(`/search?${url.toString()}`);

    const thoughtMode =
      wsMode === "visual"
        ? nextQ.trim()
          ? "visual+text"
          : "visual"
        : "agent";
    beginThought(thoughtMode);

    startTransition(async () => {
      try {
        const data = await withColdRetry(() =>
          runSearchOverWs({
            mode: wsMode,
            q: nextQ,
            media,
            onStep: (label) => pushLiveStep(setSteps, label),
          }),
        );
        applyResult(data, "meili");
        setAnswer({
          message: data.message ?? "",
          actions: data.actions ?? [],
          supportNote: Boolean(data.supportNote),
        });
        if (data.processedImage) {
          // Storyboard JPEG — update mime so <video> isn't used for a still.
          setImageMedia((prev) =>
            prev
              ? { ...prev, mime: "image/jpeg", data: data.processedImage! }
              : prev,
          );
          setImagePreview(`data:image/jpeg;base64,${data.processedImage}`);
        }
        const resultMode =
          data.mode === "visual"
            ? nextQ.trim()
              ? "visual+text"
              : "visual"
            : "agent";
        if (data.mode === "visual") setMode("visual");
        finishThought({
          nextMode: resultMode,
          engineName: String(data.engine ?? "meili"),
          plan: (data.plan as AgentPlan | undefined) ?? null,
          hitCount: ((data.hits as Hit[]) ?? []).length,
          fallback: Boolean(data.planFallback),
        });
      } catch (e) {
        setError(e instanceof Error ? e.message : "Search failed");
        setHits([]);
        setThoughtFailed(true);
        setEndedAt(performance.now());
        setDoneLabel("Oop — search tripped");
        setSteps((prev) => [
          ...prev.map((s) => ({ ...s, done: true })),
          {
            label: e instanceof Error ? e.message : "something went sideways",
            done: true,
            failed: true,
          },
        ]);
      }
    });
  }

  function runSearch(
    nextQ = q,
    nextMode: SearchUiMode = mode,
    nextScope: SearchScope = scope,
    offset = 0,
  ) {
    if (!allowed.has(nextMode)) {
      setError(`“${nextMode}” search needs a higher account tier`);
      return;
    }
    setError(null);

    if (nextMode === "agent") {
      if (imageMedia && !nextQ.trim()) {
        if (!canVisual) {
          setError("Visual search requires a member account");
          return;
        }
        setMode("visual");
        runWsSearch("visual", "", imageMedia);
        return;
      }
      runWsSearch("agent", nextQ, imageMedia);
      return;
    }

    if (nextMode === "visual") {
      if (!imageMedia) {
        setError("Attach an image, GIF, or video for visual search");
        return;
      }
      runWsSearch("visual", nextQ, imageMedia);
      return;
    }

    const url = new URLSearchParams();
    if (nextQ) url.set("q", nextQ);
    url.set("mode", nextMode);
    if (nextScope !== SEARCH_SCOPE.all) url.set("scope", nextScope);
    router.replace(`/search?${url.toString()}`);
    beginThought(nextMode, nextQ === params.get("q"));
    startTransition(async () => {
      try {
        const qs = new URLSearchParams({
          q: nextQ,
          mode: nextMode,
          limit: String(SEARCH_PAGE_SIZE),
          offset: String(offset),
        });
        if (nextScope !== SEARCH_SCOPE.all) qs.set("scope", nextScope);
        const res = await fetch(`/api/search?${qs}`);
        const data = await parseJsonResponse(res);
        if (!res.ok) throw new Error(String(data.error || "Search failed"));
        if (offset > 0) {
          setHits((prev) => [...prev, ...((data.hits as Hit[]) ?? [])]);
          setNextOffset(
            typeof data.nextOffset === "number" ? data.nextOffset : null,
          );
        } else {
          applyResult(data);
        }
        finishThought({
          nextMode,
          engineName: String(data.engine ?? ""),
          hitCount: ((data.hits as Hit[]) ?? []).length,
          fallback: String(data.engine ?? "") === "prisma",
        });
      } catch (e) {
        setError(e instanceof Error ? e.message : "Search failed");
        setHits([]);
        setThoughtFailed(true);
        setEndedAt(performance.now());
        setDoneLabel("Oop — search tripped");
        setSteps((prev) => [
          ...prev.map((s) => ({ ...s, done: true })),
          {
            label: e instanceof Error ? e.message : "something went sideways",
            done: true,
            failed: true,
          },
        ]);
      }
    });
  }

  /** From the support note. A plain search, so no wait for the model. */
  function showCats() {
    const nextMode = allowed.has("hybrid") ? "hybrid" : fallback;
    clearImage();
    setQ("cute cats");
    setMode(nextMode);
    setScope(SEARCH_SCOPE.all);
    runSearch("cute cats", nextMode, SEARCH_SCOPE.all);
    // Keep the helpline link on the page; starting a search clears it.
    setAnswer({ message: "", actions: [], supportNote: true });
  }

  function runVisualSearch(media: ImageHandoff, textQ = q) {
    if (!canVisual) {
      setError("Visual search requires a member account");
      return;
    }
    setError(null);
    setMode("visual");
    setImageMedia(media);
    setImagePreview(previewUrlFor(media));
    runWsSearch("visual", textQ.trim(), media);
  }

  function clearImage() {
    setImagePreview(null);
    setImageMedia(null);
  }

  useEffect(() => {
    const handoff = takeImageHandoff();
    if (handoff) {
      if (!canVisual) {
        setError("Visual search requires a member account — sign in as a member");
        return;
      }
      const seedQ = initialQ || params.get("q") || q;
      runVisualSearch(handoff, seedQ);
      return;
    }
    const seedQ = initialQ || params.get("q");
    if (seedQ) {
      const seedMode = clampMode(
        initialMode || params.get("mode") || undefined,
        allowed,
        fallback,
      );
      setMode(seedMode);
      runSearch(seedQ, seedMode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount / URL seed only
  }, []);

  const visible =
    scope === SEARCH_SCOPE.all
      ? hits
      : hits.filter((h) =>
          scope === SEARCH_SCOPE.clips ? h.index === "clips" : h.index === scope,
        );

  const upsellText = !capUser
    ? "Sign in for semantic search. Members unlock hybrid, visual, and agent."
    : lockedModes.length > 0
      ? "Ask an admin to promote you to member for hybrid, visual, and agent search."
      : null;

  return (
    <div className="mx-auto max-w-7xl px-5 pb-20 pt-6 sm:px-8 sm:pt-8">
      <h1 className="zune-title">
        find anything
      </h1>

      <SearchBar
        variant="universal"
        className="mt-8"
        value={q}
        onChange={setQ}
        busy={pending}
        showCamera={canVisual}
        showAgent={canAgent}
        placeholder="Stickers, posters, clips, collections…"
        imagePreviewUrl={imagePreview}
        imagePreviewMime={imageMedia?.mime ?? null}
        onClearImagePreview={clearImage}
        onSubmit={(next) => {
          if (mode === "agent") {
            if (imageMedia && !next.trim()) {
              runVisualSearch(imageMedia, "");
              return;
            }
            runSearch(next, "agent");
            return;
          }
          if (imageMedia && canVisual) {
            runVisualSearch(imageMedia, next);
            return;
          }
          runSearch(
            next,
            mode === "visual"
              ? allowed.has("hybrid")
                ? "hybrid"
                : fallback
              : mode,
          );
        }}
        onImageSearch={(file) => {
          void fileToSearchMedia(file)
            .then((media) => {
              setImageMedia(media);
              // Video: object URL for <video> preview; still/gif: data URL or blob.
              setImagePreview(
                media.mime.startsWith("video/")
                  ? URL.createObjectURL(file)
                  : media.mime === "image/gif"
                    ? URL.createObjectURL(file)
                    : previewUrlFor(media),
              );
              if (mode === "agent") {
                if (!q.trim()) {
                  runVisualSearch(media, "");
                  return;
                }
                runSearch(q, "agent");
                return;
              }
              runVisualSearch(media, q);
            })
            .catch((e) =>
              setError(e instanceof Error ? e.message : "Upload failed"),
            );
        }}
        onAgentSearch={(next) => {
          setMode("agent");
          if (imageMedia && !next.trim()) {
            runVisualSearch(imageMedia, "");
            return;
          }
          runSearch(next, "agent");
        }}
      />

      {(showThought || pending) && steps.length > 0 ? (
        <div className="mt-4 rounded-[24px] bg-surface px-4 py-3">
          <ThoughtLine
            working={pending}
            failed={thoughtFailed}
            label={thoughtLabel}
            doneLabel={doneLabel}
            steps={steps}
            startedAt={startedAt}
            endedAt={endedAt}
          />
        </div>
      ) : null}

      <MeiliTypeahead
        query={q}
        onPick={(title) => {
          setQ(title);
          if (mode === "agent") {
            runSearch(title, "agent");
            return;
          }
          if (imageMedia && canVisual) {
            runVisualSearch(imageMedia, title);
            return;
          }
          runSearch(title, mode === "visual" ? fallback : mode);
        }}
      />
      {!process.env.NEXT_PUBLIC_MEILI_HOST && suggestions.length > 0 ? (
        <ul className="mt-3 flex flex-wrap gap-2">
          {suggestions.map((s) => (
            <li key={`${s.type}-${s.id}`}>
              <SuggestionChip
                title={s.title || ""}
                type={s.type}
                onPick={(title) => {
                  setQ(title);
                  if (imageMedia && canVisual) {
                    runVisualSearch(imageMedia, title);
                    return;
                  }
                  runSearch(title, mode === "visual" ? fallback : mode);
                }}
              />
            </li>
          ))}
        </ul>
      ) : null}

      {allowed.size > 1 ? (
        <LiquidTabs
          id="search-modes"
          label="Kind of search"
          className="mt-4"
          active={mode}
          tabs={MODES.filter((m) => allowed.has(m.id)).map((m) => ({
            key: m.id,
            label: m.label,
          }))}
          onSelect={(key) => {
            const next = key as (typeof MODES)[number]["id"];
            setMode(next);
            if (next === "agent") {
              if (imageMedia && !q.trim()) {
                runVisualSearch(imageMedia, "");
                return;
              }
              runSearch(q, "agent");
              return;
            }
            if (next === "visual") {
              if (imageMedia) runVisualSearch(imageMedia, q);
              return;
            }
            if (imageMedia && canVisual) {
              setMode("visual");
              runVisualSearch(imageMedia, q);
              return;
            }
            runSearch(q, next);
          }}
        />
      ) : null}

      {upsellText ? (
        <p className="mt-4 text-sm text-secondary">
          {upsellText}{" "}
          {!capUser ? (
            <button
              type="button"
              className="font-semibold text-pink-text hover:underline"
              onClick={() => {
                window.location.assign(signInUrl());
              }}
            >
              Sign in
            </button>
          ) : null}
        </p>
      ) : null}

      {answer && !pending ? (
        <AgentSuggestions
          {...answer}
          onShowCats={mode === "agent" ? showCats : undefined}
        />
      ) : null}

      {error ? <p className="mt-3 text-sm text-danger">{error}</p> : null}

      {Object.keys(facets).length > 0 ? (
        <div className="mt-6 flex flex-wrap gap-4 text-xs">
          {Object.entries(facets).map(([facet, values]) => (
            <div key={facet}>
              <p className="mb-1 font-semibold text-secondary">
                {facet}
              </p>
              <div className="flex flex-wrap gap-1">
                {Object.entries(values)
                  .slice(0, 8)
                  .map(([v, n]) => (
                    <span
                      key={v}
                      className="rounded-full px-2 py-0.5 text-secondary bg-badge"
                    >
                      {v} ({n})
                    </span>
                  ))}
              </div>
            </div>
          ))}
        </div>
      ) : null}

      <LiquidTabs
        id="search-scope"
        label="Result type"
        className="mt-8"
        active={scope}
        tabs={SEARCH_TABS}
        onSelect={(key) => {
          const next = key as SearchScope;
          setScope(next);
          if (q.trim() || imageMedia) runSearch(q, mode, next, 0);
        }}
      />

      {visible.length ? (
        <ul className="mt-10 grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 sm:gap-x-6 md:grid-cols-4">
          {visible.map((hit) => (
            <li key={`${hit.index}-${hit.id}`}>
              <Link
                href={hrefFor(hit)}
                className="group flex h-full flex-col gap-3"
              >
                <BlobWell id={hit.id}>
                  {hit.previewUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={hit.previewUrl}
                      alt=""
                      loading="lazy"
                      className="h-full w-full rounded-media object-contain"
                    />
                  ) : (
                    <span
                      className="flex h-full items-center justify-center text-5xl font-light lowercase text-secondary"
                      aria-hidden
                    >
                      {labelFor(hit).slice(0, 1)}
                    </span>
                  )}
                </BlobWell>
                <div className="min-w-0">
                  <p className="truncate font-medium text-foreground">
                    {labelFor(hit)}
                  </p>
                  <p className="text-xs text-inactive">
                    {hit.kind || hit.index}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

      {nextOffset != null ? (
        <div className="mt-10 flex justify-center">
          <button
            type="button"
            className="btn btn-quiet"
            disabled={pending}
            onClick={() => runSearch(q, mode, scope, nextOffset)}
          >
            Load more
          </button>
        </div>
      ) : null}

      {!pending &&
      !hits.length &&
      !answer?.supportNote &&
      (q || mode === "visual") ? (
        <p className="mt-12 text-center text-secondary">No results.</p>
      ) : null}
    </div>
  );
}
