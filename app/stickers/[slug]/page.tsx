import Link from "next/link";
import { BackLink } from "@/components/back-link";
import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { Blender, VolumeX } from "lucide-react";
import { AddToCollectionButton } from "@/components/add-to-collection-button";
import { AttributionClaimForm } from "@/components/attribution-claim-form";
import { AttributionCredit } from "@/components/attribution-credit";
import { FavouriteButton } from "@/components/favourite-button";
import {
  RelatedStickersFallback,
  RelatedStickersSection,
} from "@/components/related-stickers-section";
import { MorphTarget } from "@/components/morph";
import { SendButton } from "@/components/send-button";
import { StickerWell } from "@/components/blob-well";
import { StickerDownloadButtons } from "@/components/sticker-download-buttons";
import { StickerFailedActions } from "@/components/sticker-failed-actions";
import { StickerSuperadminPurge } from "@/components/sticker-superadmin-purge";
import { WhatsAppShareButton } from "@/components/whatsapp-share-button";
import { getSession, signInUrl } from "@/lib/auth";
import { CLAIM_STATUS } from "@/lib/attribution";
import { canManageAdmins, canModerate, canUpload } from "@/lib/capabilities";
import { COLLECTION_ITEM, isInUserCollection } from "@/lib/collections";
import { FAVORITE_SUBJECT, isFavourited } from "@/lib/favorites";
import { MODERATION_STATUS } from "@/lib/moderation";
import { prisma } from "@/lib/prisma";
import { blobberPublicHref } from "@/lib/blobbers";
import {
  PROCESSING_STATUS,
  VISIBILITY,
  canAccessSticker,
  canOwnerEditSticker,
  isPublicBrowseable,
  isStickerEditor,
  previewMediaKind,
  stickerPreviewUrl,
  videoHasAudio,
  whatsappOgImageKind,
} from "@/lib/stickers";

import { publicSiteUrl } from "@/lib/site-url";

function publicBase(): string {
  return publicSiteUrl();
}

/** WhatsApp: ~80 chars suffice for og:description. */
function ogDescription(raw: string | null | undefined): string {
  const d = (raw ?? "").trim();
  if (!d) return "A sticker.";
  if (d.length <= 80) return d;
  return `${d.slice(0, 77)}...`;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const sticker = await prisma.sticker.findUnique({
    where: { slug },
    select: {
      id: true,
      slug: true,
      title: true,
      description: true,
      visibility: true,
      moderationStatus: true,
      processingStatus: true,
      uploadedById: true,
      createdById: true,
      media: {
        select: { kind: true, status: true, width: true, sizeBytes: true },
      },
    },
  });
  if (!sticker) return { title: "Sticker" };

  const shareable = canAccessSticker(sticker, {
    viewerId: null,
    isAdmin: false,
  });
  if (!shareable) return { title: sticker.title };

  const base = publicBase();
  const desc = ogDescription(sticker.description);
  const pageUrl = `${base}/stickers/${sticker.slug}`;
  const kind = whatsappOgImageKind(sticker.media);
  const imageUrl = kind
    ? `${base}/api/stickers/${sticker.id}/media/${kind}`
    : undefined;

  return {
    metadataBase: new URL(base),
    title: sticker.title,
    description: desc,
    openGraph: {
      title: sticker.title,
      description: desc,
      url: pageUrl,
      ...(imageUrl ? { images: [{ url: imageUrl }] } : {}),
    },
    twitter: {
      card: "summary_large_image",
      title: sticker.title,
      description: desc,
      ...(imageUrl ? { images: [imageUrl] } : {}),
    },
  };
}

export default async function StickerDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const sticker = await prisma.sticker.findUnique({
    where: { slug },
    include: {
      createdBy: { select: { username: true, displayName: true } },
      blobber: { select: { id: true, displayName: true, slug: true, userId: true } },
      category: { select: { name: true, slug: true } },
      tags: { include: { tag: true } },
      media: true,
      remixedFrom: { select: { slug: true, title: true } },
    },
  });
  if (!sticker) notFound();

  const reqHeaders = await headers();
  const session = await getSession(
    new Request("http://localhost", { headers: reqHeaders }),
  );

  // session.user already has role/status from authUser — no second user-by-id.
  let viewerId: bigint | null = null;
  let isAdmin = false;
  let isSuperadmin = false;
  let canRemix = false;
  let contactDefaults: { contactName: string; contactEmail: string } | undefined;
  let claimBlobber: { id: string; displayName: string } | null = null;
  if (session?.user?.id) {
    viewerId = BigInt(session.user.id);
    const caps = {
      role: session.user.role,
      accountStatus: session.user.accountStatus,
    };
    isAdmin = canModerate(caps);
    isSuperadmin = canManageAdmins(caps);
    canRemix = canUpload(caps);
    contactDefaults = {
      contactName: session.user.displayName,
      contactEmail: session.user.email ?? "",
    };
  }

  const isOwner =
    viewerId != null &&
    isStickerEditor(sticker, viewerId, sticker.blobber?.userId ?? null);

  if (
    !canAccessSticker(
      { ...sticker, blobberUserId: sticker.blobber?.userId ?? null },
      { viewerId, isAdmin },
    )
  ) {
    notFound();
  }

  const [pendingClaim, favourited, inCollection, linkedBlobber] =
    viewerId != null
      ? await Promise.all([
          prisma.attributionClaim.findFirst({
            where: {
              stickerId: sticker.id,
              claimantId: viewerId,
              status: CLAIM_STATUS.pending,
            },
            select: { id: true },
          }),
          isFavourited(viewerId, FAVORITE_SUBJECT.sticker, sticker.id),
          isInUserCollection(viewerId, COLLECTION_ITEM.sticker, sticker.id),
          prisma.blobber.findUnique({
            where: { userId: viewerId },
            select: { id: true, displayName: true },
          }),
        ])
      : [null, false, false, null];

  if (linkedBlobber) {
    claimBlobber = {
      id: linkedBlobber.id.toString(),
      displayName: linkedBlobber.displayName,
    };
  }

  const displayKind = previewMediaKind(sticker.media);
  const hasAudio = videoHasAudio(sticker.media);

  const creditLabel = sticker.blobber?.displayName ?? "";
  const blobberHref = sticker.blobber
    ? blobberPublicHref(sticker.blobber)
    : null;

  const showRelated = isPublicBrowseable(sticker);
  const mediaUrl = `/api/stickers/${sticker.id}/media/${displayKind}`;
  const pageUrl = `${publicBase()}/stickers/${sticker.slug}`;
  const shareable = canAccessSticker(sticker, { viewerId: null, isAdmin: false });
  const signInHref = signInUrl({ redirectTo: `/stickers/${sticker.slug}` });

  return (
    <section className="mx-auto max-w-7xl px-5 pb-20 pt-6 sm:px-8 sm:pt-8">
      <BackLink href="/stickers" label="Stickers" />

      <div className="mt-6 grid gap-8 lg:grid-cols-2 lg:gap-16">
        <MorphTarget
          name={`sticker-${sticker.slug}`}
          className="mx-auto w-full max-w-[34rem] lg:sticky lg:top-28 lg:self-start"
        >
          <StickerWell
            id={sticker.id.toString()}
            src={mediaUrl}
            poster={stickerPreviewUrl(sticker.id, sticker.media)}
            alt={sticker.title}
            video={displayKind === "video"}
            soundToggle={!!hasAudio}
            priority
          />
        </MorphTarget>

        <div className="min-w-0">
          <h1 className="name-title">{sticker.title}</h1>
          <div className="mt-3 text-base">
            <AttributionCredit
              label={creditLabel}
              sourceUrl={sticker.sourceUrl}
              blobberHref={blobberHref}
              showInfo={!!sticker.sourceUrl}
              className="[&_span]:text-base"
            />
          </div>
          {hasAudio === false ? (
            <p className="mt-2 inline-flex items-center gap-1.5 text-sm text-secondary">
              <VolumeX className="h-4 w-4" strokeWidth={1.75} aria-hidden />
              No sound
            </p>
          ) : null}

          <div className="mt-7 flex flex-wrap gap-2.5">
            {shareable ? (
              <SendButton
                mediaUrl={mediaUrl}
                pageUrl={pageUrl}
                title={sticker.title}
              />
            ) : null}
            <FavouriteButton
              subjectType={FAVORITE_SUBJECT.sticker}
              subjectId={sticker.id.toString()}
              initialFavourited={favourited}
              initialLikesCount={Number(sticker.likesCount)}
              signedIn={!!viewerId}
              signInHref={signInHref}
              variant="pill"
            />
            <AddToCollectionButton
              stickerId={sticker.id.toString()}
              initialInCollection={inCollection}
              signedIn={!!viewerId}
              signInHref={signInHref}
              variant="pill"
            />
            {canRemix ? (
              <Link href={`/stickers/${sticker.slug}/remix`} className="btn btn-quiet">
                <Blender className="h-4 w-4" strokeWidth={1.75} aria-hidden />
                Remix
              </Link>
            ) : null}
            {shareable ? <WhatsAppShareButton pageUrl={pageUrl} /> : null}
            {(isOwner || isAdmin) &&
            canOwnerEditSticker(sticker.moderationStatus) ? (
              <>
                <Link
                  href={`/stickers/${sticker.slug}/compose`}
                  className="btn btn-quiet"
                >
                  Edit composition
                </Link>
                <Link
                  href={`/stickers/${sticker.slug}/edit`}
                  className="btn btn-quiet"
                >
                  Edit metadata
                </Link>
              </>
            ) : null}
          </div>
          {(isOwner || isAdmin) &&
          !canOwnerEditSticker(sticker.moderationStatus) ? (
            <p className="mt-3 text-sm text-secondary">
              Waiting for review — editing unlocks after approval or when an
              admin requests changes.
            </p>
          ) : null}

          {sticker.description ? (
            <p className="mt-8 max-w-prose text-base leading-relaxed">
              {sticker.description}
            </p>
          ) : null}

          {sticker.remixedFrom ? (
            <p className="mt-4 text-sm text-secondary">
              Remixed from{" "}
              <Link
                href={`/stickers/${sticker.remixedFrom.slug}`}
                className="font-semibold text-pink-text hover:underline"
              >
                {sticker.remixedFrom.title}
              </Link>
            </p>
          ) : null}

          {sticker.category || sticker.tags.length > 0 ? (
            <ul className="mt-6 flex flex-wrap gap-2">
              {sticker.category ? (
                <li>
                  <Link
                    href={`/stickers?category=${encodeURIComponent(sticker.category.slug)}`}
                    className="inline-flex min-h-9 items-center rounded-full bg-foreground px-4 text-sm font-semibold text-background"
                  >
                    {sticker.category.name}
                  </Link>
                </li>
              ) : null}
              {sticker.tags.map(({ tag }) => (
                <li
                  key={tag.id.toString()}
                  className="inline-flex min-h-9 items-center rounded-full bg-surface px-4 text-sm"
                >
                  {tag.name}
                </li>
              ))}
            </ul>
          ) : null}

          <StickerDownloadButtons
            stickerId={sticker.id.toString()}
            useGlassDirect={
              sticker.visibility === VISIBILITY.public &&
              sticker.moderationStatus === MODERATION_STATUS.approved &&
              sticker.processingStatus === PROCESSING_STATUS.ready
            }
            media={sticker.media.map((m) => ({
              kind: m.kind,
              status: m.status,
              mimeType: m.mimeType,
              glassObjectId: m.glassObjectId,
            }))}
          />

          {(isOwner || isAdmin) && !isPublicBrowseable(sticker) ? (
            <p className="mt-6 text-sm text-secondary">
              Status: {sticker.moderationStatus.replaceAll("_", " ")} ·{" "}
              {sticker.processingStatus}
              {sticker.visibility !== VISIBILITY.public
                ? ` · ${sticker.visibility}`
                : ""}
            </p>
          ) : null}

          {(isOwner || isAdmin) &&
          sticker.processingStatus === PROCESSING_STATUS.failed ? (
            <StickerFailedActions
              stickerId={sticker.id.toString()}
              processingError={sticker.processingError}
            />
          ) : null}

          {isSuperadmin ? (
            <StickerSuperadminPurge stickerId={sticker.id.toString()} />
          ) : null}

          <AttributionClaimForm
            stickerId={sticker.id.toString()}
            signedIn={viewerId != null}
            signInHref={signInHref}
            defaults={contactDefaults}
            initialBlobber={claimBlobber}
            alreadyPending={!!pendingClaim}
          />

          <p className="mt-6 text-sm text-secondary">
            Popularity {sticker.popularityScore.toString()} ·{" "}
            {sticker.likesCount.toString()} likes ·{" "}
            {sticker.collectionMembershipCount.toString()} collections ·{" "}
            {sticker.printMembershipCount.toString()} prints
          </p>
        </div>
      </div>

      {showRelated ? (
        <Suspense fallback={<RelatedStickersFallback />}>
          <RelatedStickersSection stickerId={sticker.id} />
        </Suspense>
      ) : null}
    </section>
  );
}
