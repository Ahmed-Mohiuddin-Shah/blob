import Link from "next/link";
import { FAVORITE_SUBJECT, type FavoriteUiType } from "@/lib/favorites";
import { COLLECTION_ITEM } from "@/lib/collections";
import { blobShape } from "@/lib/blob-shape";
import { BlobWell } from "./blob-well";
import { FavouriteButton } from "./favourite-button";
import { AddToCollectionButton } from "./add-to-collection-button";
import { MorphSource } from "./morph";

export type LibraryCardProps = {
  id: string;
  title: string;
  href: string;
  thumbUrl?: string | null;
  author?: string;
  blobberHref?: string | null;
  favourited?: boolean;
  inCollection?: boolean;
  signedIn?: boolean;
  signInHref?: string;
  showActions?: boolean;
  subjectType: FavoriteUiType | typeof COLLECTION_ITEM.postSlide;
  likesCount?: number;
  ratio?: string | null;
  kindLabel?: string;
};

export function LibraryCard({
  id,
  title,
  href,
  thumbUrl,
  author,
  blobberHref,
  favourited,
  inCollection,
  signedIn,
  signInHref,
  showActions,
  subjectType,
  likesCount,
  ratio,
  kindLabel,
}: LibraryCardProps) {
  const favType =
    subjectType === COLLECTION_ITEM.postSlide
      ? FAVORITE_SUBJECT.post
      : (subjectType as FavoriteUiType);
  return (
    <article className="group relative">
      <MorphSource
        name={`lib-${subjectType}-${id}`}
        src={thumbUrl ?? null}
        title={title}
        shape={blobShape(id)}
      >
        <Link href={href} className="block">
          <BlobWell id={id}>
            {thumbUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={thumbUrl}
                alt=""
                className="h-full w-full rounded-media object-contain"
              />
            ) : (
              <span className="flex h-full items-center justify-center text-4xl font-light lowercase text-secondary">
                {title.slice(0, 1)}
              </span>
            )}
          </BlobWell>
        </Link>
      </MorphSource>
      <div className="mt-3 min-w-0 px-1">
        <Link href={href} className="block truncate font-medium">
          {title}
        </Link>
        <p className="truncate text-xs text-secondary">
          {kindLabel ? `${kindLabel} · ` : ""}
          {ratio ? `${ratio} · ` : ""}
          {blobberHref ? (
            <Link href={blobberHref} className="hover:text-pink-text">
              {author}
            </Link>
          ) : (
            author
          )}
        </p>
      </div>
      {showActions ? (
        <div className="mt-2 flex gap-1">
          <FavouriteButton
            subjectType={favType}
            subjectId={id}
            initialFavourited={!!favourited}
            initialLikesCount={likesCount}
            signedIn={!!signedIn}
            signInHref={signInHref}
          />
          {subjectType !== COLLECTION_ITEM.postSlide ? (
            <AddToCollectionButton
              subjectType={subjectType}
              subjectId={id}
              initialInCollection={!!inCollection}
              signedIn={!!signedIn}
              signInHref={signInHref}
            />
          ) : (
            <AddToCollectionButton
              subjectType={COLLECTION_ITEM.postSlide}
              subjectId={id}
              signedIn={!!signedIn}
              signInHref={signInHref}
            />
          )}
        </div>
      ) : null}
    </article>
  );
}
