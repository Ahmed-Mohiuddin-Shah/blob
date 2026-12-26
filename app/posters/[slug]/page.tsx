import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { BackLink } from "@/components/back-link";
import { MorphTarget } from "@/components/morph";
import { BlobWell } from "@/components/blob-well";
import { FavouriteButton } from "@/components/favourite-button";
import { AddToCollectionButton } from "@/components/add-to-collection-button";
import { AttributionCredit } from "@/components/attribution-credit";
import { AttributionClaimForm } from "@/components/attribution-claim-form";
import { getSession, signInUrl } from "@/lib/auth";
import { canModerate } from "@/lib/capabilities";
import { COLLECTION_ITEM, isInUserCollection } from "@/lib/collections";
import { FAVORITE_SUBJECT, isFavourited } from "@/lib/favorites";
import { canAccessLibraryItem } from "@/lib/library";
import { prisma } from "@/lib/prisma";
import { blobberPublicHref } from "@/lib/blobbers";

export default async function PosterDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const poster = await prisma.poster.findUnique({
    where: { slug },
    include: {
      blobber: { select: { id: true, displayName: true, slug: true, userId: true } },
      category: { select: { name: true, slug: true } },
      tags: { include: { tag: true } },
    },
  });
  if (!poster) notFound();

  const reqHeaders = await headers();
  const session = await getSession(
    new Request("http://localhost", { headers: reqHeaders }),
  );
  const viewerId = session?.user?.id ? BigInt(session.user.id) : null;
  const isAdmin = !!(
    session?.user &&
    canModerate({
      role: session.user.role ?? "user",
      accountStatus: session.user.accountStatus ?? "active",
    })
  );
  if (
    !canAccessLibraryItem(
      { ...poster, blobberUserId: poster.blobber?.userId ?? null },
      { viewerId, isAdmin },
    )
  ) {
    notFound();
  }

  const [favourited, inCollection] = viewerId
    ? await Promise.all([
        isFavourited(viewerId, FAVORITE_SUBJECT.poster, poster.id),
        isInUserCollection(viewerId, COLLECTION_ITEM.poster, poster.id),
      ])
    : [false, false];
  const signInHref = signInUrl({ redirectTo: `/posters/${poster.slug}` });
  const display = poster.displayGlassObjectId
    ? `/api/posters/${poster.id}/media/display`
    : `/api/posters/${poster.id}/media/thumbnail`;

  return (
    <section className="mx-auto max-w-7xl px-5 pb-20 pt-6 sm:px-8 sm:pt-8">
      <BackLink href="/posters" label="Posters" />
      <div className="mt-6 grid gap-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <MorphTarget name={`lib-poster-${poster.id}`}>
          <BlobWell id={poster.id.toString()}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={display}
              alt={poster.title}
              className="h-full w-full rounded-media object-contain"
            />
          </BlobWell>
        </MorphTarget>
        <div>
          <h1 className="name-title">{poster.title}</h1>
          <p className="mt-2 text-sm text-secondary">
            {poster.ratioBucket === "other" ? "Other" : poster.ratioBucket}
            {poster.width && poster.height
              ? ` · ${poster.width}×${poster.height}`
              : ""}
          </p>
          {poster.blobber ? (
            <div className="mt-4">
              <AttributionCredit
                label={poster.blobber.displayName}
                blobberHref={blobberPublicHref(poster.blobber)}
                sourceUrl={poster.sourceUrl}
              />
            </div>
          ) : null}
          {poster.description ? (
            <p className="mt-6 max-w-prose text-base leading-relaxed">
              {poster.description}
            </p>
          ) : null}
          <div className="mt-7 flex flex-wrap gap-2.5">
            <FavouriteButton
              subjectType={FAVORITE_SUBJECT.poster}
              subjectId={poster.id.toString()}
              initialFavourited={favourited}
              initialLikesCount={Number(poster.likesCount)}
              signedIn={!!viewerId}
              signInHref={signInHref}
              variant="pill"
            />
            <AddToCollectionButton
              subjectType={COLLECTION_ITEM.poster}
              subjectId={poster.id.toString()}
              initialInCollection={inCollection}
              signedIn={!!viewerId}
              signInHref={signInHref}
              variant="pill"
            />
            <a
              href={`/api/posters/${poster.id}/media/original?download=1`}
              className="btn btn-quiet"
            >
              Download
            </a>
          </div>
          {poster.tags.length ? (
            <ul className="mt-6 flex flex-wrap gap-2">
              {poster.tags.map(({ tag }) => (
                <li
                  key={tag.id.toString()}
                  className="rounded-full bg-surface px-3 py-1 text-xs text-secondary"
                >
                  {tag.name}
                </li>
              ))}
            </ul>
          ) : null}
          {viewerId ? (
            <div className="mt-10">
              <AttributionClaimForm
                stickerId={poster.id.toString()}
                signedIn
                signInHref={signInHref}
                endpoint={`/api/posters/${poster.id}/attribution-claims`}
              />
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
