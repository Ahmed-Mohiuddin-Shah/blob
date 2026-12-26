"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { BlobberCombobox, type BlobberPick } from "./blobber-combobox";
import { BusyButton } from "./busy-button";
import { TagPillsInput } from "./tag-pills-input";
import { VISIBILITIES, VISIBILITY } from "@/lib/stickers";
import type { CategoryOption } from "./sticker-create-form";

type Kind = "poster" | "clip" | "post";

export function LibraryCreateForm({
  kind,
  categories,
}: {
  kind: Kind;
  categories: CategoryOption[];
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] = useState<string>(VISIBILITY.public);
  const [categoryId, setCategoryId] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [attributionMode, setAttributionMode] = useState("self");
  const [blobber, setBlobber] = useState<BlobberPick | null>(null);
  const [sourceUrl, setSourceUrl] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const heading =
    kind === "poster" ? "Upload a poster" : kind === "clip" ? "Upload a clip" : "Upload a post";
  const accept =
    kind === "poster"
      ? "image/png,image/svg+xml,.svg"
      : kind === "clip"
        ? "video/mp4,video/*"
        : "image/png,image/jpeg,image/webp";
  const hint =
    kind === "poster"
      ? "PNG up to 40 MiB or SVG up to 8 MiB. Long edge 3840."
      : kind === "clip"
        ? "Video up to 90 seconds, 80 MiB, long edge 3840. Audio is kept when present."
        : "1–20 PNG, JPEG or WebP slides. Mixed ratios are fine. Each slide 20 MiB / 3840.";

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.set("title", title);
      form.set("description", description);
      form.set("visibility", visibility);
      form.set("categoryId", categoryId);
      form.set("tags", tags.join(","));
      form.set("attributionMode", attributionMode);
      if (blobber) {
        if (blobber.id) form.set("blobberId", blobber.id);
        form.set("blobberDisplayName", blobber.displayName);
      }
      form.set("sourceUrl", sourceUrl);
      if (kind === "post") {
        for (const f of files) form.append("slides", f);
      } else if (files[0]) {
        form.set("file", files[0]);
      } else {
        throw new Error("Choose a file");
      }
      const res = await fetch(`/api/${kind}s`, { method: "POST", body: form });
      const json = (await res.json()) as { error?: string; slug?: string };
      if (!res.ok) throw new Error(json.error || "Upload failed");
      const path = kind === "post" ? `/posts/${json.slug}` : `/${kind}s/${json.slug}`;
      router.push(path);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl px-5 pb-20 pt-8 sm:px-8">
      <h2 className="section-title">{heading}</h2>
      <p className="mt-2 max-w-xl text-base leading-7 text-secondary">{hint}</p>
      <form onSubmit={(e) => void submit(e)} className="mt-8 max-w-2xl space-y-5 text-sm">
        <label className="block">
          <span className="text-secondary">
            {kind === "post" ? "Slides" : "File"}
          </span>
          <input
            required
            type="file"
            accept={accept}
            multiple={kind === "post"}
            onChange={(e) => setFiles([...(e.target.files ?? [])])}
            className="mt-1 block w-full text-sm"
          />
        </label>
        <label className="block">
          <span className="text-secondary">Title</span>
          <input
            required
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="mt-1 w-full rounded-field bg-surface px-4 py-2.5 outline-none"
          />
        </label>
        <label className="block">
          <span className="text-secondary">Description</span>
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="mt-1 w-full rounded-field bg-surface px-4 py-2.5 outline-none"
          />
        </label>
        <label className="block">
          <span className="text-secondary">Attribution</span>
          <select
            value={attributionMode}
            onChange={(e) => setAttributionMode(e.target.value)}
            className="mt-1 w-full rounded-field bg-surface px-4 py-2.5 outline-none"
          >
            <option value="self">Me (my Blobber)</option>
            <option value="none">Unknown / no credit</option>
            <option value="other">Another Blobber</option>
          </select>
        </label>
        {attributionMode === "other" ? (
          <>
            <BlobberCombobox value={blobber} onChange={setBlobber} />
            <label className="block">
              <span className="text-secondary">Source link</span>
              <input
                value={sourceUrl}
                onChange={(e) => setSourceUrl(e.target.value)}
                className="mt-1 w-full rounded-field bg-surface px-4 py-2.5 outline-none"
              />
            </label>
          </>
        ) : null}
        <label className="block">
          <span className="text-secondary">Category</span>
          <select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="mt-1 w-full rounded-field bg-surface px-4 py-2.5 outline-none"
          >
            <option value="">None</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <TagPillsInput value={tags} onChange={setTags} />
        <label className="block">
          <span className="text-secondary">Visibility</span>
          <select
            value={visibility}
            onChange={(e) => setVisibility(e.target.value)}
            className="mt-1 w-full rounded-field bg-surface px-4 py-2.5 outline-none"
          >
            {VISIBILITIES.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </label>
        {error ? (
          <p className="text-sm text-danger" role="alert">
            {error}
          </p>
        ) : null}
        <BusyButton type="submit" busy={busy} className="btn btn-accent">
          {busy ? "Uploading…" : "Submit for review"}
        </BusyButton>
      </form>
    </div>
  );
}
