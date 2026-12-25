import { Download } from "lucide-react";
import { glassPublicObjectUrl } from "@/lib/glass";
import { MEDIA_ASSET_STATUS, MEDIA_KIND } from "@/lib/stickers";

const SIZE_KINDS = [
  MEDIA_KIND.image,
  MEDIA_KIND.chat,
  MEDIA_KIND.thumbnail,
] as const;

export type DownloadMedia = {
  kind: string;
  status: string;
  mimeType?: string | null;
  glassObjectId: string;
};

function labelFor(kind: string, mime: string | null | undefined): string {
  const m = (mime ?? "").toLowerCase();
  const isGif = m === "image/gif";
  const isVideo = m.startsWith("video/");
  if (kind === MEDIA_KIND.image) {
    if (isGif) return "Full GIF";
    if (isVideo) return "Full Video";
    return "Full";
  }
  if (kind === MEDIA_KIND.chat) {
    if (isGif) return "Chat GIF";
    if (isVideo) return "Chat Video";
    return "Chat";
  }
  if (kind === MEDIA_KIND.thumbnail) {
    if (isGif) return "Thumbnail GIF";
    if (isVideo) return "Thumbnail Video";
    return "Thumbnail";
  }
  return kind;
}

/** Download links: matrix size slots only (never og/storyboard). */
export function StickerDownloadButtons({
  stickerId,
  useGlassDirect,
  media,
}: {
  stickerId: string;
  /** True when approved + public (object linked into public PRISM). */
  useGlassDirect: boolean;
  media: DownloadMedia[];
}) {
  const ready = new Map(
    media
      .filter((m) => m.status === MEDIA_ASSET_STATUS.ready)
      .map((m) => [m.kind, m]),
  );
  const items = SIZE_KINDS.filter((k) => ready.has(k)).map((kind) => {
    const asset = ready.get(kind)!;
    return { kind, label: labelFor(kind, asset.mimeType), asset };
  });
  if (items.length === 0) return null;

  return (
    <div className="mt-8">
      <h2 className="text-sm font-semibold">Downloads</h2>
      <ul className="mt-3 flex flex-wrap gap-2">
        {items.map(({ kind, label, asset }) => {
          const href = useGlassDirect
            ? glassPublicObjectUrl(asset.glassObjectId)
            : `/api/stickers/${stickerId}/media/${kind}`;
          return (
            <li key={kind}>
              <a
                href={href}
                download
                target={useGlassDirect ? "_blank" : undefined}
                rel={useGlassDirect ? "noopener noreferrer" : undefined}
                className="btn btn-quiet"
              >
                <Download className="h-4 w-4" strokeWidth={1.75} aria-hidden />
                {label}
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
