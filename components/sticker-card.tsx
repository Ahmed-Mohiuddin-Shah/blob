import Link from "next/link";
import { Blender, Volume2 } from "lucide-react";
import { FAVORITE_SUBJECT } from "@/lib/favorites";
import { blobShape } from "@/lib/blob-shape";
import { COLLECTION_ITEM } from "@/lib/collections";
import { AttributionCredit } from "./attribution-credit";
import { AddToCollectionButton } from "./add-to-collection-button";
import { CardMoreActions } from "./card-more-actions";
import { FavouriteButton } from "./favourite-button";
import { RemoveFromCollectionButton } from "./remove-from-collection-button";
import { MorphSource } from "./morph";
import { StickerWell } from "./blob-well";

export type StickerCardProps = {
  title: string;
  author: string;
  sourceUrl?: string | null;
  blobberHref?: string | null;
  type: string;
  href: string;
  thumbUrl?: string | null;
  status?: string | null;
  /** VIDEO only: whether downloadable mp4 has muxed audio. */
  hasAudio?: boolean | null;
  /** When set, show Remix icon button (member+). */
  remixHref?: string | null;
  /** Sticker id for favourite / collection actions. */
  stickerId?: string | null;
  favourited?: boolean;
  inCollection?: boolean;
  signedIn?: boolean;
  signInHref?: string;
  showActions?: boolean;
  /** Owner remove from this collection (min 1 sticker enforced by API). */
  collectionSlug?: string | null;
  canRemoveFromCollection?: boolean;
  /** Above-fold media priority for LCP. */
  priority?: boolean;
  /** Names the row when one page shows the same sticker twice. */
  place?: string;
};

export function StickerCard({
  title,
  author,
  sourceUrl,
  blobberHref,
  type,
  href,
  thumbUrl,
  status,
  hasAudio = null,
  remixHref,
  stickerId,
  favourited = false,
  inCollection = false,
  signedIn = false,
  signInHref,
  showActions = false,
  collectionSlug,
  canRemoveFromCollection = false,
  priority = false,
  place,
}: StickerCardProps) {
  const actions = showActions && stickerId;
  const hasMore = !!actions || !!remixHref;
  const id = stickerId ?? href;
  const sound = type === "VIDEO" && hasAudio;
  const badge = type === "GIF" ? "GIF" : type === "VIDEO" ? "Video" : null;

  const more = (
    <>
      {actions ? (
        <AddToCollectionButton
          stickerId={stickerId}
          initialInCollection={inCollection}
          signedIn={signedIn}
          signInHref={signInHref}
          variant="icon"
        />
      ) : null}
      {remixHref ? <RemixLink href={remixHref} /> : null}
    </>
  );

  return (
    <div className="group">
      <div className="relative">
        <MorphSource
          name={`sticker-${href.split("/").pop()}`}
          place={place}
          src={thumbUrl ?? null}
          title={title}
          shape={blobShape(id)}
        >
          <Link href={href} className="block" aria-label={title}>
            <StickerWell
              id={id}
              src={thumbUrl ?? null}
              alt=""
              priority={priority}
            />
          </Link>
        </MorphSource>

        <div className="pointer-events-none absolute left-1 top-1 z-20 flex flex-wrap items-center gap-1.5">
          {sound ? (
            <span
              className="flex h-8 w-8 items-center justify-center rounded-full bg-foreground text-background"
              title="Has sound"
            >
              <Volume2 className="h-4 w-4" strokeWidth={1.75} aria-hidden />
              <span className="sr-only">Has sound</span>
            </span>
          ) : badge ? (
            <span className="rounded-full bg-foreground px-2.5 py-1 text-xs font-semibold text-background">
              {badge}
            </span>
          ) : null}
          {status ? (
            <span className="rounded-full bg-badge px-2.5 py-1 text-xs font-semibold text-foreground first-letter:uppercase">
              {status.replaceAll("_", " ")}
            </span>
          ) : null}
        </div>

        {collectionSlug && stickerId ? (
          <RemoveFromCollectionButton
            collectionSlug={collectionSlug}
            subjectType={COLLECTION_ITEM.sticker}
            subjectId={stickerId}
            canRemove={canRemoveFromCollection}
          />
        ) : null}

        {hasMore ? (
          <div className="absolute bottom-0 right-0 z-20 flex flex-col gap-1.5">
            <div className="hidden flex-col gap-1.5 opacity-0 transition-opacity duration-200 focus-within:opacity-100 group-hover:opacity-100 [@media(hover:hover)]:flex">
              {more}
            </div>
            {actions ? (
              <FavouriteButton
                subjectType={FAVORITE_SUBJECT.sticker}
                subjectId={stickerId}
                initialFavourited={favourited}
                signedIn={signedIn}
                signInHref={signInHref}
                variant="icon"
              />
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="relative px-1 pt-3">
        <Link
          href={href}
          className={`block truncate text-sm font-semibold hover:text-pink-text ${
            hasMore ? "[@media(hover:none)]:pr-10" : ""
          }`}
        >
          {title}
        </Link>
        <AttributionCredit
          label={author}
          sourceUrl={sourceUrl}
          blobberHref={blobberHref}
          className={hasMore ? "mt-0.5 [@media(hover:none)]:pr-10" : "mt-0.5"}
        />
        {/* On a phone three buttons would cover most of the sticker. */}
        {hasMore ? (
          <CardMoreActions label={`More for ${title}`}>{more}</CardMoreActions>
        ) : null}
      </div>
    </div>
  );
}

function RemixLink({ href }: { href: string }) {
  return (
    <Link
      href={href}
      title="Remix"
      aria-label="Remix"
      className="flex h-11 w-11 items-center justify-center rounded-full bg-badge text-foreground transition-transform hover:scale-105"
    >
      <Blender className="h-5 w-5" strokeWidth={1.75} />
    </Link>
  );
}
