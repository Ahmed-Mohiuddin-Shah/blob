import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { BackLink } from "@/components/back-link";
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

export default async function ClipDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const clip = await prisma.clip.findUnique({
    where: { slug },
    include: {
      blobber: { select: { id: true, displayName: true, slug: true, userId: true } },
      tags: { include: { tag: true } },
    },
  });
  if (!clip) notFound();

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
      { ...clip, blobberUserId: clip.blobber?.userId ?? null },
      { viewerId, isAdmin },
    )
  ) {
    notFound();
  }

  const [favourited, inCollection] = viewerId
    ? await Promise.all([
        isFavourited(viewerId, FAVORITE_SUBJECT.clip, clip.id),
        isInUserCollection(viewerId, COLLECTION_ITEM.clip, clip.id),
      ])
    : [false, false];
  const signInHref = signInUrl({ redirectTo: `/clips/${clip.slug}` });

  return (
    <section className="mx-auto max-w-7xl px-5 pb-20 pt-6 sm:px-8 sm:pt-8">
      <BackLink href="/clips" label="Clips" />
      <div className="mt-6 grid gap-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <video
          className="w-full rounded-media bg-surface"
          controls
          playsInline
          muted={!clip.hasAudio}
          poster={`/api/clips/${clip.id}/media/thumbnail`}
          src={`/api/clips/${clip.id}/media/playback`}
        />
        <div>
          <h1 className="name-title">{clip.title}</h1>
          <p className="mt-2 text-sm text-secondary">
            {clip.hasAudio ? "Sound on unmute" : "Silent — this clip has no audio"}
            {clip.durationMs ? ` · ${Math.round(clip.durationMs / 1000)}s` : ""}
          </p>
          {clip.blobber ? (
            <div className="mt-4">
              <AttributionCredit
                label={clip.blobber.displayName}
                blobberHref={blobberPublicHref(clip.blobber)}
                sourceUrl={clip.sourceUrl}
              />
            </div>
          ) : null}
          {clip.description ? (
            <p className="mt-6 max-w-prose text-base leading-relaxed">
              {clip.description}
            </p>
          ) : null}
          <div className="mt-7 flex flex-wrap gap-2.5">
            <FavouriteButton
              subjectType={FAVORITE_SUBJECT.clip}
              subjectId={clip.id.toString()}
              initialFavourited={favourited}
              initialLikesCount={Number(clip.likesCount)}
              signedIn={!!viewerId}
              signInHref={signInHref}
              variant="pill"
            />
            <AddToCollectionButton
              subjectType={COLLECTION_ITEM.clip}
              subjectId={clip.id.toString()}
              initialInCollection={inCollection}
              signedIn={!!viewerId}
              signInHref={signInHref}
              variant="pill"
            />
            <a
              href={`/api/clips/${clip.id}/media/playback?download=1`}
              className="btn btn-quiet"
            >
              Download
            </a>
          </div>
          {viewerId ? (
            <div className="mt-10">
              <AttributionClaimForm
                stickerId={clip.id.toString()}
                signedIn
                signInHref={signInHref}
                endpoint={`/api/clips/${clip.id}/attribution-claims`}
              />
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
