"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BusyButton } from "./busy-button";
import { StickerMedia } from "./sticker-media";
import { PROCESSING_STATUS } from "@/lib/stickers";

export type ModerationItem = {
  id: string;
  title: string;
  slug: string;
  author: string;
  type: string;
  status: string;
  processingStatus: string;
  processingError?: string | null;
  thumbUrl: string;
  /** Prior revision still when available (open-queue diff). */
  prevThumbUrl?: string | null;
  /** Previously published — reject restores prior revision instead of purge. */
  wasPublished?: boolean;
  createdAt: string;
  moderationNote?: string | null;
};

type SimilarItem = {
  id: string;
  slug: string;
  title: string;
  thumbUrl: string;
};

function SimilarInLibrary({ stickerId }: { stickerId: string }) {
  const [items, setItems] = useState<SimilarItem[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(`/api/stickers/${stickerId}/similar`);
        const json = (await res.json()) as { items?: SimilarItem[] };
        if (!cancelled) setItems(res.ok ? (json.items ?? []) : []);
      } catch {
        if (!cancelled) setItems([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [stickerId]);

  if (items === null) {
    return (
      <p className="text-xs text-inactive">Looking for similar stickers…</p>
    );
  }
  if (items.length === 0) {
    return (
      <p className="text-xs text-inactive">No similar stickers in library.</p>
    );
  }

  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-secondary">
        Similar in library
      </p>
      <div className="mt-2 grid grid-cols-5 gap-2">
        {items.map((s) => (
          <Link
            key={s.id}
            href={`/stickers/${s.slug}`}
            title={s.title}
            className="aspect-square overflow-hidden rounded-2xl border border-divider bg-background"
          >
            <StickerMedia src={s.thumbUrl} seed={s.title} alt={s.title} />
          </Link>
        ))}
      </div>
    </div>
  );
}

export function StickerModerationList({
  items,
  canModerate,
}: {
  items: ModerationItem[];
  canModerate: boolean;
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [noteFor, setNoteFor] = useState<string | null>(null);
  const [note, setNote] = useState("");

  async function act(id: string, action: "approve" | "reject") {
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch(`/api/stickers/${id}/${action}`, { method: "POST" });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? "Action failed");
        return;
      }
      router.refresh();
    } catch {
      setError("Action failed");
    } finally {
      setBusyId(null);
    }
  }

  async function reprocess(id: string) {
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch(`/api/stickers/${id}/reprocess`, { method: "POST" });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? "Retry failed");
        return;
      }
      router.refresh();
    } catch {
      setError("Retry failed");
    } finally {
      setBusyId(null);
    }
  }

  async function requestEdit(id: string) {
    const trimmed = note.trim();
    if (!trimmed) {
      setError("Edit request needs a note");
      return;
    }
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch(`/api/stickers/${id}/request-edit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note: trimmed }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? "Request edit failed");
        return;
      }
      setNoteFor(null);
      setNote("");
      router.refresh();
    } catch {
      setError("Request edit failed");
    } finally {
      setBusyId(null);
    }
  }

  if (items.length === 0) {
    return (
      <p className="py-10 text-center text-sm text-secondary">Nothing pending.</p>
    );
  }

  return (
    <div className="space-y-4">
      {error ? (
        <p className="text-sm text-accent-orange" role="alert">
          {error}
        </p>
      ) : null}
      {items.map((item) => (
        <div
          key={item.id}
          className="flex flex-col gap-4 rounded-[1.5rem] border border-divider bg-surface p-4"
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <div className="flex shrink-0 gap-2">
              {item.prevThumbUrl ? (
                <a
                  href={`/stickers/${item.slug}`}
                  className="h-24 w-24 overflow-hidden rounded-2xl opacity-70"
                  title="Previous revision"
                >
                  <StickerMedia
                    src={item.prevThumbUrl}
                    seed={`${item.title}-prev`}
                    alt={`${item.title} previous`}
                  />
                </a>
              ) : null}
              <a
                href={`/stickers/${item.slug}`}
                className="h-24 w-24 overflow-hidden rounded-2xl"
                title={item.prevThumbUrl ? "Current revision" : undefined}
              >
                <StickerMedia
                  src={item.thumbUrl}
                  seed={item.title}
                  alt={item.title}
                />
              </a>
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{item.title}</p>
              <p className="mt-0.5 text-xs text-secondary">
                by {item.author} · {item.type} ·{" "}
                {item.status.replaceAll("_", " ")}
                {item.processingStatus !== PROCESSING_STATUS.ready
                  ? ` · ${item.processingStatus}`
                  : ""}
              </p>
              <p className="mt-0.5 text-xs text-inactive">
                {new Date(item.createdAt).toLocaleString()}
              </p>
              {item.processingStatus === PROCESSING_STATUS.failed &&
              item.processingError ? (
                <p className="mt-2 text-xs text-accent-orange" role="alert">
                  {item.processingError}
                </p>
              ) : null}
              {item.moderationNote ? (
                <p className="mt-2 text-xs text-accent-orange">
                  Note: {item.moderationNote}
                </p>
              ) : null}
              {noteFor === item.id ? (
                <div className="mt-3 space-y-2">
                  <textarea
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    rows={3}
                    placeholder="What should they change?"
                    className="w-full rounded-2xl border border-divider bg-background px-3 py-2 text-sm outline-none focus:border-accent-pink/50"
                  />
                  <div className="flex flex-wrap gap-2">
                    <BusyButton
                      type="button"
                      busy={busyId === item.id}
                      onClick={() => requestEdit(item.id)}
                      className="rounded-full bg-accent-gradient px-4 py-2 text-xs font-semibold text-white"
                    >
                      Send edit request
                    </BusyButton>
                    <button
                      type="button"
                      onClick={() => {
                        setNoteFor(null);
                        setNote("");
                      }}
                      className="rounded-full border border-divider px-4 py-2 text-xs font-semibold text-secondary"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
            {canModerate ? (
              <div className="flex flex-wrap gap-2">
                {item.processingStatus === PROCESSING_STATUS.failed ? (
                  <BusyButton
                    type="button"
                    busy={busyId === item.id}
                    onClick={() => void reprocess(item.id)}
                    className="rounded-full bg-accent-gradient px-4 py-2 text-xs font-semibold text-white"
                  >
                    Retry
                  </BusyButton>
                ) : null}
                <BusyButton
                  type="button"
                  busy={busyId === item.id}
                  disabled={item.processingStatus !== PROCESSING_STATUS.ready}
                  onClick={() => act(item.id, "approve")}
                  className="rounded-full bg-accent-gradient px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                >
                  Approve
                </BusyButton>
                <BusyButton
                  type="button"
                  busy={busyId === item.id}
                  onClick={() => {
                    setNoteFor(item.id);
                    setNote("");
                    setError(null);
                  }}
                  className="rounded-full border border-divider bg-background px-4 py-2 text-xs font-semibold text-secondary"
                >
                  Request edit
                </BusyButton>
                <Link
                  href={`/stickers/${item.slug}/compose`}
                  className="rounded-full border border-divider bg-background px-4 py-2 text-xs font-semibold text-secondary"
                >
                  Composition
                </Link>
                <Link
                  href={`/stickers/${item.slug}/edit`}
                  className="rounded-full border border-divider bg-background px-4 py-2 text-xs font-semibold text-secondary"
                >
                  Edit
                </Link>
                <BusyButton
                  type="button"
                  busy={busyId === item.id}
                  onClick={() => {
                    const msg = item.wasPublished
                      ? "Reject this edit and restore the previous published version?"
                      : "Reject and permanently delete this sticker from GLASS and the database?";
                    if (!confirm(msg)) {
                      return;
                    }
                    void act(item.id, "reject");
                  }}
                  className="rounded-full border border-divider bg-background px-4 py-2 text-xs font-semibold text-accent-orange"
                >
                  Reject
                </BusyButton>
              </div>
            ) : item.processingStatus === PROCESSING_STATUS.failed ? (
              <BusyButton
                type="button"
                busy={busyId === item.id}
                onClick={() => void reprocess(item.id)}
                className="rounded-full bg-accent-gradient px-4 py-2 text-xs font-semibold text-white"
              >
                Retry
              </BusyButton>
            ) : null}
          </div>
          {canModerate && item.processingStatus === PROCESSING_STATUS.ready ? (
            <SimilarInLibrary stickerId={item.id} />
          ) : null}
        </div>
      ))}
    </div>
  );
}
