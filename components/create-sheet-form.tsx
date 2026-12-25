"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type { PrintExportPayload } from "blob-editor/print";
import { MAX_SHEET_STICKERS } from "@/lib/prints";
import { VISIBILITY } from "@/lib/stickers";
import { BusyButton } from "./busy-button";
import {
  EditorShell,
  EditorStep,
  EditorTitle,
  PrintLayout,
  useBlobUrl,
  useSiteTheme,
} from "./editor-shell";
import {
  StickerPickerDialog,
  type PickerSticker,
} from "./sticker-picker-dialog";
import { useLeaveGuard } from "./use-leave-guard";

type Props = {
  initialStickers?: PickerSticker[];
  /** Open picker immediately when empty */
  requirePickerFirst?: boolean;
};

/** Fetched first, so a redirect to file storage cannot block reading the pixels back. */
async function loadSticker(url: string): Promise<HTMLImageElement | null> {
  const res = await fetch(url);
  if (!res.ok) return null;
  const objectUrl = URL.createObjectURL(await res.blob());
  try {
    const img = new Image();
    img.src = objectUrl;
    await img.decode();
    return img;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function CreateSheetForm({
  initialStickers = [],
  requirePickerFirst = true,
}: Props) {
  const router = useRouter();
  const theme = useSiteTheme();
  const [stickers, setStickers] = useState<PickerSticker[]>(
    initialStickers.slice(0, MAX_SHEET_STICKERS),
  );
  const [pickerOpen, setPickerOpen] = useState(
    requirePickerFirst && initialStickers.length === 0,
  );
  const [payload, setPayload] = useState<PrintExportPayload | null>(null);
  const [preview, showPreview] = useBlobUrl();
  const [name, setName] = useState("");
  const [ackNonPublic, setAckNonPublic] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [edited, setEdited] = useState(false);
  const mayLeave = useLeaveGuard(!done && (edited || !!payload));

  // Stickers taken out of the picker may still be on the page; the server only needs those used.
  const [known, setKnown] = useState<Record<string, PickerSticker>>(() =>
    Object.fromEntries(initialStickers.map((s) => [s.id, s])),
  );
  const used = [...new Set(payload?.document.items.map((i) => i.asset_id))];
  const hasNonPublic = used.some(
    (id) => known[id]?.visibility !== VISIBILITY.public,
  );

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!payload) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/sheets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          document: payload.document,
          stickerIds: used,
          acknowledgeNonPublic: ackNonPublic || !hasNonPublic,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        slug?: string;
      };
      if (!json.slug) {
        throw new Error(json.error ?? "Saving the sheet failed. Try again.");
      }
      setDone(true);
      router.replace(`/prints/sheets/${json.slug}`);
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : "Saving the sheet failed. Try again.",
      );
      setSaving(false);
    }
  }

  const picker = (
    <StickerPickerDialog
      open={pickerOpen}
      onClose={() => setPickerOpen(false)}
      selected={stickers}
      onConfirm={(sel) => {
        setStickers(sel);
        setKnown((k) => ({
          ...k,
          ...Object.fromEntries(sel.map((s) => [s.id, s])),
        }));
        setPickerOpen(false);
      }}
    />
  );

  if (stickers.length === 0 && !edited && !payload) {
    return (
      <EditorShell>
        <EditorStep
          title="New sticker sheet"
          backLabel="Back to prints"
          onBack={() => router.push("/prints")}
        >
          <div className="mx-auto flex min-h-full max-w-md flex-col items-center justify-center gap-5 pb-16 text-center">
            <p className="text-2xl font-semibold tracking-tight">
              Choose the stickers to print
            </p>
            <BusyButton
              type="button"
              onClick={() => setPickerOpen(true)}
              className="min-h-11 rounded-full bg-accent-gradient px-6 py-3 text-sm font-semibold text-white"
            >
              Pick stickers
            </BusyButton>
            <p className="text-sm text-secondary">
              Up to {MAX_SHEET_STICKERS} per sheet. Saved sheets are always
              public.
            </p>
          </div>
        </EditorStep>
        {picker}
      </EditorShell>
    );
  }

  return (
    <EditorShell>
      <div className={payload ? "hidden" : "h-full"}>
        <PrintLayout
          themeMode={theme}
          title={<EditorTitle>New sticker sheet</EditorTitle>}
          exportLabel="Next"
          assets={stickers.map((s) => ({
            id: s.id,
            label: s.title,
            thumbUrl: s.thumbUrl,
          }))}
          resolveAsset={(id) => {
            const s = known[id];
            return s ? loadSticker(s.fullUrl) : null;
          }}
          trayActions={
            <button
              type="button"
              className="blob-btn"
              onClick={() => setPickerOpen(true)}
            >
              Choose stickers ({stickers.length}/{MAX_SHEET_STICKERS})
            </button>
          }
          onDirtyChange={setEdited}
          onCancel={() => {
            if (mayLeave()) router.replace("/prints");
          }}
          onExport={(p) => {
            showPreview(p.previewPng);
            setError(null);
            setPayload(p);
          }}
        />
      </div>

      {payload ? (
        <EditorStep
          title="Sheet details"
          backLabel="Back to layout"
          onBack={
            saving
              ? undefined
              : () => {
                  setPayload(null);
                  setEdited(true);
                }
          }
        >
          <div className="mx-auto grid max-w-4xl gap-8 pb-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={preview}
                alt="Your sheet"
                className="mx-auto max-h-64 border border-divider md:max-h-[60vh]"
              />
            ) : null}
            <form onSubmit={submit} className="space-y-5 text-sm">
              <label className="block">
                <span className="text-secondary">Name</span>
                <input
                  required
                  pattern=".*\S.*"
                  title="Give your sheet a name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={200}
                  disabled={saving}
                  className="mt-1 w-full rounded-2xl border border-divider bg-surface px-4 py-2.5 outline-none transition focus:border-accent-pink/50 disabled:opacity-50"
                />
              </label>
              {hasNonPublic ? (
                <label className="flex items-start gap-3 rounded-2xl border border-divider bg-surface p-4">
                  <input
                    type="checkbox"
                    required
                    checked={ackNonPublic}
                    onChange={(e) => setAckNonPublic(e.target.checked)}
                    disabled={saving}
                    className="mt-0.5 h-5 w-5 flex-none accent-accent-pink"
                  />
                  <span>
                    I understand this sheet is always public. Private or
                    unlisted stickers in it will be visible on the printable
                    download. See{" "}
                    <a
                      href="/terms"
                      target="_blank"
                      className="font-semibold underline underline-offset-2"
                    >
                      Terms
                    </a>
                    .
                  </span>
                </label>
              ) : (
                <p className="text-secondary">
                  Anyone can see and download a saved sheet.
                </p>
              )}
              {error ? (
                <p
                  className="rounded-2xl border border-accent-orange px-4 py-3"
                  role="alert"
                >
                  {error}
                </p>
              ) : null}
              <BusyButton
                type="submit"
                busy={saving}
                className="min-h-11 w-full rounded-full bg-accent-gradient px-6 py-3 text-sm font-semibold text-white"
              >
                {saving ? "Making your sheet…" : "Save sheet"}
              </BusyButton>
            </form>
          </div>
        </EditorStep>
      ) : null}
      {picker}
    </EditorShell>
  );
}
