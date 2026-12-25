import Link from "next/link";
import { FAVORITE_SUBJECT } from "@/lib/favorites";
import { FavouriteButton } from "./favourite-button";
import { blobShape } from "@/lib/blob-shape";
import { CollectionCollage } from "./collection-collage";
import { MorphSource } from "./morph";

export type CollectionCardProps = {
  id?: string;
  name: string;
  href: string;
  author: string;
  stickerCount: number;
  tags?: { name: string }[];
  previewThumbUrls?: string[];
  favourited?: boolean;
  signedIn?: boolean;
  signInHref?: string;
  showActions?: boolean;
};

export function CollectionCard({
  id,
  name,
  href,
  author,
  stickerCount,
  previewThumbUrls = [],
  favourited = false,
  signedIn = false,
  signInHref,
  showActions = false,
}: CollectionCardProps) {
  const actions = showActions && id;

  const seed = id ?? href;

  return (
    <div className="group">
      <div className="relative">
        <MorphSource
          name={`collection-${href.split("/").pop()}`}
          src={previewThumbUrls[0] ?? null}
          title={name}
          shape={blobShape(seed)}
        >
          <Link href={href} className="block" aria-label={name}>
            <CollectionCollage urls={previewThumbUrls} seed={seed} alt="" />
          </Link>
        </MorphSource>

        {actions ? (
          <div className="absolute bottom-0 right-0 z-10">
            <FavouriteButton
              subjectType={FAVORITE_SUBJECT.collection}
              subjectId={id}
              initialFavourited={favourited}
              signedIn={signedIn}
              signInHref={signInHref}
              variant="icon"
            />
          </div>
        ) : null}
      </div>

      <div className="px-1 pt-3">
        <Link
          href={href}
          className="block truncate text-sm font-semibold hover:text-pink-text"
        >
          {name}
        </Link>
        <p className="mt-0.5 truncate text-xs text-secondary">
          {stickerCount} collectible{stickerCount === 1 ? "" : "s"} · {author}
        </p>
      </div>
    </div>
  );
}
