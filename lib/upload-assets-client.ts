import {
  remapAssetIds,
  type CompositionDocument,
  type ExportPayload,
} from "blob-editor/core";

export class RequestError extends Error {}

/** Turn a failed response into something a person can act on. */
export async function readJson<T>(res: Response, fallback: string): Promise<T> {
  const json = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new RequestError(json.error ?? fallback);
  return json;
}

/** Files already sent, so trying again after a failed save does not upload them twice. */
const uploaded = new WeakMap<Blob, string>();

const EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "video/mp4": "mp4",
};

/**
 * Store every new file of an export and return the document pointing at the stored ids.
 * Numeric ids are already stored; the server copies the ones that belong to someone else.
 */
export async function uploadExportAssets(
  payload: ExportPayload,
  durationMs?: number,
): Promise<CompositionDocument> {
  const ids: Record<string, string> = {};
  for (const asset of payload.assets) {
    if (/^\d+$/.test(asset.id)) continue;
    let id = uploaded.get(asset.blob);
    if (!id) {
      const form = new FormData();
      const name = `${asset.role}.${EXT[asset.blob.type] ?? "bin"}`;
      form.set("file", asset.blob, name);
      form.set("width", String(asset.width));
      form.set("height", String(asset.height));
      if (asset.role === "primary" && durationMs != null) {
        form.set("durationMs", String(durationMs));
      }
      const res = await fetch("/api/assets", { method: "POST", body: form });
      id = (await readJson<{ id: string }>(res, "Uploading your images failed")).id;
      uploaded.set(asset.blob, id);
    }
    ids[asset.id] = id;
  }
  return remapAssetIds(payload.document, ids);
}

/** The still previews every save sends along with the document. */
export function exportForm(
  payload: ExportPayload,
  document: CompositionDocument,
): FormData {
  const form = new FormData();
  form.set("document", JSON.stringify(document));
  form.set("chat", payload.exports.chat, "chat.png");
  form.set("thumbnail", payload.exports.thumbnail, "thumbnail.png");
  form.set("full", payload.exports.full, "full.png");
  if (payload.mask) form.set("mask", payload.mask, "mask.png");
  return form;
}
