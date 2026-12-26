"use client";

import { ImagePlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { ExportPayload } from "blob-editor/core";
import { prepareSourceMedia } from "blob-editor/prepare";
import { prepareEditorImage } from "@/lib/prepare-editor-image";
import {
  isVideoSource,
  MAX_VIDEO_DURATION_MS,
  maxDurationMsForKind,
  primaryMediaKind,
  VISIBILITIES,
  VISIBILITY,
} from "@/lib/stickers";
import {
  exportForm,
  readJson,
  uploadExportAssets,
} from "@/lib/upload-assets-client";
import { BlobberCombobox, type BlobberPick } from "./blobber-combobox";
import { BusyButton } from "./busy-button";
import {
  BlobEditor,
  EditorShell,
  EditorStep,
  EDITOR_COLORS,
  EditorTitle,
  resolveStoredAsset,
  useBlobUrl,
  useSiteTheme,
} from "./editor-shell";
import { TagPillsInput } from "./tag-pills-input";
import { useLeaveGuard } from "./use-leave-guard";

export type CategoryOption = { id: string; name: string; slug: string };

type Meta = {
  title: string;
  description: string;
  attributionMode: string;
  blobber: BlobberPick | null;
  sourceUrl: string;
  categoryId: string;
  tags: string[];
  visibility: string;
};

type Step = "pick" | "edit" | "details";

const emptyMeta: Meta = {
  title: "",
  description: "",
  attributionMode: "self",
  blobber: null,
  sourceUrl: "",
  categoryId: "",
  tags: [],
  visibility: VISIBILITY.public,
};

export function StickerCreateForm({
  categories,
  initialDocument,
  remixedFromStickerId,
  parentCompositionId,
  defaultTitle,
  heading = "Create a sticker",
  cancelHref,
  onEditingChange,
}: {
  categories: CategoryOption[];
  /** Remix: the parent's design. Its files are copied by the server on save. */
  initialDocument?: unknown;
  remixedFromStickerId?: string;
  parentCompositionId?: string;
  defaultTitle?: string;
  heading?: string;
  /** Where "back" goes from the editor. Without it, back returns to choosing a file. */
  cancelHref?: string;
  /** Upload picker hides type tabs while the sticker editor is open. */
  onEditingChange?: (editing: boolean) => void;
}) {
  const router = useRouter();
  const theme = useSiteTheme();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<Step>(initialDocument ? "edit" : "pick");
  const [meta, setMeta] = useState<Meta>({
    ...emptyMeta,
    title: defaultTitle ?? "",
  });
  const [source, setSource] = useState<{
    file: File;
    durationMs?: number;
  } | null>(null);
  const [payload, setPayload] = useState<ExportPayload | null>(null);
  const [preview, showPreview] = useBlobUrl();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [edited, setEdited] = useState(false);
  const [done, setDone] = useState(false);
  // Nothing is stored until the last step, so a picked file already counts as work.
  const mayLeave = useLeaveGuard(!done && (!!source || edited || !!payload));

  useEffect(() => {
    onEditingChange?.(step !== "pick");
    return () => onEditingChange?.(false);
  }, [step, onEditingChange]);

  async function onPickFile(file: File) {
    setPreparing(true);
    setError(null);
    try {
      const prepared = await prepareSourceMedia(
        file,
        isVideoSource(file)
          ? { maxDurationMs: MAX_VIDEO_DURATION_MS }
          : undefined,
      );
      setSource({ file: prepared.file, durationMs: prepared.durationMs });
      setStep("edit");
    } catch (e) {
      setError(
        e instanceof Error && e.message
          ? e.message
          : "This file couldn't be opened. Try another one.",
      );
    } finally {
      setPreparing(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!payload) return;
    if (meta.attributionMode === "other" && !meta.blobber?.displayName) {
      setError("Choose or create the Blobber to credit.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const document = await uploadExportAssets(payload, source?.durationMs);
      const form = exportForm(payload, document);
      form.set("title", meta.title.trim());
      form.set("description", meta.description.trim());
      form.set("attributionMode", meta.attributionMode);
      if (meta.blobber?.id) form.set("blobberId", meta.blobber.id);
      if (meta.blobber?.displayName) {
        form.set("blobberDisplayName", meta.blobber.displayName);
      }
      form.set("sourceUrl", meta.sourceUrl.trim());
      form.set("categoryId", meta.categoryId);
      form.set("tags", meta.tags.join(", "));
      form.set("visibility", meta.visibility);
      if (remixedFromStickerId) {
        form.set("remixedFromStickerId", remixedFromStickerId);
      }
      if (parentCompositionId) {
        form.set("parentCompositionId", parentCompositionId);
      }
      const res = await fetch("/api/stickers", { method: "POST", body: form });
      await readJson(res, "Saving failed. Try again.");
      setDone(true);
      router.replace("/profile/uploads");
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : "Saving failed. Try again.",
      );
      setBusy(false);
    }
  }

  function backFromEditor() {
    if (!mayLeave()) return;
    if (cancelHref) {
      router.replace(cancelHref);
      return;
    }
    setSource(null);
    setPayload(null);
    setEdited(false);
    setStep("pick");
  }

  if (step === "pick") {
    return (
      <div className="mx-auto max-w-7xl px-5 pb-20 pt-8 sm:px-8">
        <div className="mx-auto flex max-w-lg flex-col items-center justify-center gap-5 py-16 text-center">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif,video/mp4"
            className="sr-only"
            tabIndex={-1}
            aria-label="Image, GIF or video"
            disabled={preparing}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void onPickFile(file);
            }}
          />
          <div className="blob-a blob-breathe flex h-44 w-44 items-center justify-center bg-accent-gradient text-on-accent">
            <ImagePlus className="h-14 w-14" strokeWidth={1.25} aria-hidden />
          </div>
          <p className="section-title">Start with an image, GIF or video</p>
          <BusyButton
            type="button"
            busy={preparing}
            onClick={() => fileInputRef.current?.click()}
            className="btn btn-accent"
          >
            {preparing ? "Preparing…" : "Choose media"}
          </BusyButton>
          {error ? (
            <p className="text-sm text-danger" role="alert">
              {error}
            </p>
          ) : null}
          <p className="text-sm text-secondary">
            PNG, JPEG, WebP, GIF or MP4. It stays on your device until you
            submit.
          </p>
        </div>
      </div>
    );
  }

  return (
    <EditorShell>
      {/* Stays mounted behind the details, so going back keeps undo and every edit. */}
      <div className={step === "edit" ? "h-full" : "hidden"}>
        <BlobEditor
          layout="fill"
          {...EDITOR_COLORS}
          themeMode={theme}
          title={<EditorTitle>{heading}</EditorTitle>}
          exportLabel="Next"
          sourceAsset={source?.file}
          document={initialDocument}
          resolveAsset={resolveStoredAsset}
          prepareAsset={prepareEditorImage}
          maxDurationMs={
            isVideoSource(source?.file)
              ? MAX_VIDEO_DURATION_MS
              : maxDurationMsForKind(primaryMediaKind(initialDocument))
          }
          onDirtyChange={setEdited}
          onCancel={backFromEditor}
          onExport={(p) => {
            setPayload(p);
            showPreview(p.exports.full);
            setError(null);
            setStep("details");
          }}
        />
      </div>

      {step === "details" ? (
        <EditorStep
          title="Sticker details"
          backLabel="Back to editor"
          onBack={busy ? undefined : () => setStep("edit")}
        >
          <div className="mx-auto grid max-w-4xl gap-8 pb-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
            <div className="mx-auto w-40 md:sticky md:top-0 md:w-full md:self-start">
              {preview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={preview}
                  alt="Your sticker"
                  className="aspect-square w-full rounded-field bg-surface object-contain"
                />
              ) : null}
            </div>
            <form onSubmit={submit} className="space-y-5 text-sm">
              <label className="block">
                <span className="text-secondary">Title</span>
                <input
                  required
                  maxLength={200}
                  value={meta.title}
                  onChange={(e) => setMeta((m) => ({ ...m, title: e.target.value }))}
                  className="mt-1 w-full rounded-field bg-surface px-4 py-2.5 outline-none transition"
                />
              </label>
              <label className="block">
                <span className="text-secondary">Description</span>
                <textarea
                  rows={3}
                  value={meta.description}
                  onChange={(e) =>
                    setMeta((m) => ({ ...m, description: e.target.value }))
                  }
                  className="mt-1 w-full rounded-field bg-surface px-4 py-2.5 outline-none transition"
                />
              </label>
              <label className="block">
                <span className="text-secondary">Attribution</span>
                <select
                  required
                  value={meta.attributionMode}
                  onChange={(e) =>
                    setMeta((m) => ({
                      ...m,
                      attributionMode: e.target.value,
                      blobber: e.target.value === "other" ? m.blobber : null,
                      sourceUrl: e.target.value === "other" ? m.sourceUrl : "",
                    }))
                  }
                  className="mt-1 w-full rounded-field bg-surface px-4 py-2.5 outline-none transition"
                >
                  <option value="self">Me (my Blobber)</option>
                  <option value="none">Unknown / no credit</option>
                  <option value="other">Another Blobber</option>
                </select>
              </label>
              {meta.attributionMode === "other" ? (
                <>
                  <label className="block">
                    <span className="text-secondary">Blobber</span>
                    <BlobberCombobox
                      value={meta.blobber}
                      onChange={(blobber) => setMeta((m) => ({ ...m, blobber }))}
                    />
                  </label>
                  <label className="block">
                    <span className="text-secondary">Source URL (optional)</span>
                    <input
                      type="url"
                      value={meta.sourceUrl}
                      onChange={(e) =>
                        setMeta((m) => ({ ...m, sourceUrl: e.target.value }))
                      }
                      className="mt-1 w-full rounded-field bg-surface px-4 py-2.5 outline-none transition"
                    />
                  </label>
                </>
              ) : null}
              <label className="block">
                <span className="text-secondary">Category</span>
                <select
                  value={meta.categoryId}
                  onChange={(e) =>
                    setMeta((m) => ({ ...m, categoryId: e.target.value }))
                  }
                  className="mt-1 w-full rounded-field bg-surface px-4 py-2.5 outline-none transition"
                >
                  <option value="">None</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-secondary">Tags</span>
                <div className="mt-1">
                  <TagPillsInput
                    value={meta.tags}
                    onChange={(tags) => setMeta((m) => ({ ...m, tags }))}
                  />
                </div>
              </label>
              <label className="block">
                <span className="text-secondary">Visibility</span>
                <select
                  value={meta.visibility}
                  onChange={(e) =>
                    setMeta((m) => ({ ...m, visibility: e.target.value }))
                  }
                  className="mt-1 w-full rounded-field bg-surface px-4 py-2.5 outline-none transition"
                >
                  {VISIBILITIES.map((v) => (
                    <option key={v} value={v}>
                      {v[0]!.toUpperCase() + v.slice(1)}
                    </option>
                  ))}
                </select>
              </label>
              {error ? (
                <p
                  className="rounded-field border border-accent-orange px-4 py-3"
                  role="alert"
                >
                  {error}
                </p>
              ) : null}
              <BusyButton
                type="submit"
                busy={busy}
                className="btn btn-accent w-full"
              >
                Submit for review
              </BusyButton>
            </form>
          </div>
        </EditorStep>
      ) : null}
    </EditorShell>
  );
}
