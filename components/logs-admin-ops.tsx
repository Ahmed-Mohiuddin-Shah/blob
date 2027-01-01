"use client";

import { useActionState, useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  backfillWhatsAppOgAction,
  enrichAllSearchMetaAction,
  enrichMissingSearchMetaAction,
  reencodeAnimatedMediaAction,
  reindexCatalogAction,
  type EnrichCounts,
  type LogsOpState,
} from "@/app/actions/admin-logs-ops";
import { BusyButton } from "./busy-button";
import { useDialogA11y } from "./use-dialog-a11y";

type OpId = "reindex" | "og" | "enrich" | "redo" | "reencode";

const OP_COPY: Record<
  OpId,
  { title: string; body: string; confirmLabel: string }
> = {
  reindex: {
    title: "Reindex catalog",
    body: "Queue an app-local job to push the full catalog into Meilisearch (titles, tags, descriptions — no AI). Heavy on Meili / the app process; prefer off-peak. Not run on remote encode workers.",
    confirmLabel: "Queue catalog reindex",
  },
  og: {
    title: "Re-encode missing WhatsApp OG",
    body: "Queue composition encode for stickers that have a full image but no WhatsApp OG JPEG (includes failed leftovers). This is a heavy operation and may hog CPU / workers / Glass. Prefer off-peak.",
    confirmLabel: "Queue OG re-encodes",
  },
  enrich: {
    title: "Generate missing captions",
    body: "Queue AI captions for approved stickers, posters, clips and posts that have none. Each result waits in Search meta review. Heavy on the AI host; prefer off-peak.",
    confirmLabel: "Queue missing captions",
  },
  redo: {
    title: "Redo all captions",
    body: "Queue new AI captions for every approved sticker, poster, clip and post. Current text stays live until you approve each new draft, one at a time. Compare a small sample first.",
    confirmLabel: "Queue full redo",
  },
  reencode: {
    title: "Re-encode media",
    body: "Queue full composition encode for all GIF and VIDEO stickers so chat / thumbnail / full match the format matrix. This is a heavy process (CPU, workers, Glass) — prefer off-peak.",
    confirmLabel: "Queue media re-encodes",
  },
};

const initial: LogsOpState = {};

const total = (c: EnrichCounts) => c.sticker + c.poster + c.clip + c.post;
const perType = (c: EnrichCounts) =>
  `${c.sticker} stickers, ${c.poster} posters, ${c.clip} clips, ${c.post} posts`;

/** Superadmin: catalog reindex + OG backfill + search enrich, each behind confirm. */
export function LogsAdminOps({
  missingOgCount,
  missingMeta,
  allMeta,
  animatedMediaCount,
}: {
  missingOgCount: number;
  missingMeta: EnrichCounts;
  allMeta: EnrichCounts;
  animatedMediaCount: number;
}) {
  const [reindexState, reindexAction, reindexPending] = useActionState(
    reindexCatalogAction,
    initial,
  );
  const [ogState, ogAction, ogPending] = useActionState(
    backfillWhatsAppOgAction,
    initial,
  );
  const [enrichState, enrichAction, enrichPending] = useActionState(
    enrichMissingSearchMetaAction,
    initial,
  );
  const [redoState, redoAction, redoPending] = useActionState(
    enrichAllSearchMetaAction,
    initial,
  );
  const [reencodeState, reencodeAction, reencodePending] = useActionState(
    reencodeAnimatedMediaAction,
    initial,
  );

  const [pendingOp, setPendingOp] = useState<OpId | null>(null);
  const [understood, setUnderstood] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const busy =
    reindexPending || ogPending || enrichPending || redoPending || reencodePending;

  function openConfirm(op: OpId) {
    setUnderstood(false);
    setPendingOp(op);
  }

  const closeConfirm = useCallback(() => {
    if (busy) return;
    setPendingOp(null);
    setUnderstood(false);
  }, [busy]);

  const panelRef = useDialogA11y(!!pendingOp, closeConfirm);

  const countHint =
    pendingOp === "og"
      ? `${missingOgCount} sticker${missingOgCount === 1 ? "" : "s"}`
      : pendingOp === "enrich"
        ? perType(missingMeta)
        : pendingOp === "redo"
          ? perType(allMeta)
        : pendingOp === "reencode"
          ? `${animatedMediaCount} GIF/VIDEO sticker${animatedMediaCount === 1 ? "" : "s"}`
          : "full catalog";

  return (
    <div className="rounded-card bg-surface p-5">
      <h2 className="text-sm font-semibold text-secondary">
        Heavy admin ops
      </h2>
      <p className="mt-2 text-sm text-secondary">
        Reindex Meili, backfill WhatsApp OG JPEGs, queue AI captions, or
        re-encode GIF/VIDEO media. Each action asks for confirmation first.
      </p>

      <div className="mt-4 flex flex-wrap gap-3">
        <BusyButton
          type="button"
          busy={reindexPending}
          disabled={busy && !reindexPending}
          onClick={() => openConfirm("reindex")}
          className="btn btn-accent"
        >
          Reindex catalog
        </BusyButton>
        <BusyButton
          type="button"
          busy={ogPending}
          disabled={busy && !ogPending}
          onClick={() => openConfirm("og")}
          className="btn btn-quiet"
        >
          Re-encode missing WhatsApp OG
          {missingOgCount > 0 ? ` (${missingOgCount})` : ""}
        </BusyButton>
        <BusyButton
          type="button"
          busy={enrichPending}
          disabled={busy && !enrichPending}
          onClick={() => openConfirm("enrich")}
          className="btn btn-quiet"
        >
          Generate missing captions
          {total(missingMeta) > 0 ? ` (${total(missingMeta)})` : ""}
        </BusyButton>
        <BusyButton
          type="button"
          busy={redoPending}
          disabled={busy && !redoPending}
          onClick={() => openConfirm("redo")}
          className="btn btn-quiet"
        >
          Redo all captions
        </BusyButton>
        <BusyButton
          type="button"
          busy={reencodePending}
          disabled={busy && !reencodePending}
          onClick={() => openConfirm("reencode")}
          className="btn btn-quiet"
        >
          Re-encode media
          {animatedMediaCount > 0 ? ` (${animatedMediaCount})` : ""}
        </BusyButton>
      </div>

      <OpResult state={reindexState} label="Queued catalog reindex" />
      <OpResult state={ogState} label="Queued OG re-encodes" />
      <OpResult state={enrichState} label="Queued missing captions" />
      <OpResult state={redoState} label="Queued caption redo" />
      <OpResult state={reencodeState} label="Queued media re-encodes" />

      {mounted && pendingOp
        ? createPortal(
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
              role="dialog"
              aria-modal="true"
              aria-labelledby="logs-heavy-op-title"
              onClick={closeConfirm}
            >
              <div
                ref={panelRef}
                className="w-full max-w-md rounded-field border border-divider bg-surface p-6 shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <p
                  id="logs-heavy-op-title"
                  className="text-sm font-semibold text-pink-text"
                >
                  {OP_COPY[pendingOp].title}
                </p>
                <p className="mt-3 text-sm text-secondary">
                  {OP_COPY[pendingOp].body}
                </p>
                <p className="mt-2 text-sm font-semibold">
                  Scope: {countHint}
                </p>
                <label className="mt-4 flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={understood}
                    onChange={(e) => setUnderstood(e.target.checked)}
                  />
                  <span>I understand this may hog resources</span>
                </label>
                <div className="mt-6 flex flex-wrap gap-2">
                  <form
                    action={
                      pendingOp === "reindex"
                        ? reindexAction
                        : pendingOp === "og"
                          ? ogAction
                          : pendingOp === "enrich"
                            ? enrichAction
                            : pendingOp === "redo"
                              ? redoAction
                              : reencodeAction
                    }
                    onSubmit={() => {
                      setPendingOp(null);
                      setUnderstood(false);
                    }}
                  >
                    <BusyButton
                      type="submit"
                      busy={busy}
                      disabled={!understood || busy}
                      className="btn btn-accent"
                    >
                      {OP_COPY[pendingOp].confirmLabel}
                    </BusyButton>
                  </form>
                  <button
                    type="button"
                    onClick={closeConfirm}
                    disabled={busy}
                    className="btn btn-quiet"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

function OpResult({
  state,
  label,
}: {
  state: LogsOpState;
  label?: string;
}) {
  if (state.error) {
    return (
      <p className="mt-3 text-sm text-danger" role="alert">
        {state.error}
      </p>
    );
  }
  if (state.ok && state.result) {
    return (
      <p className="mt-3 text-sm text-secondary">
        Indexed {state.result.stickers} stickers,{" "}
        {state.result.collections} collections, {state.result.sheets} sheets,{" "}
        {state.result.packs} packs, {state.result.blobbers} blobbers
        {state.result.errors ? ` · ${state.result.errors} errors` : ""}.
      </p>
    );
  }
  if (state.ok && typeof state.queued === "number" && label) {
    return (
      <p className="mt-3 text-sm text-secondary">
        {label}: {state.queued}
      </p>
    );
  }
  return null;
}
