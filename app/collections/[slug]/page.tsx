import Link from "next/link";
import { MessageCircle } from "lucide-react";
import { CollectionCollage } from "@/components/collection-collage";
import { MorphTarget } from "@/components/morph";
import { PrintPaper } from "@/components/print-paper";
import { BackLink } from "@/components/back-link";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { FavouriteButton } from "@/components/favourite-button";
import { CollectionDetailActions } from "@/components/collection-detail-actions";
import { CollectionPrintActions } from "@/components/collection-print-actions";
import { RemoveFromCollectionButton } from "@/components/remove-from-collection-button";
import { StickerGrid } from "@/components/sticker-grid";
import { LibraryGrid } from "@/components/library-grid";
import { resolveCollectionCards } from "@/lib/collection-items";
import { getSession, signInUrl } from "@/lib/auth";
import { COLLECTION_ITEM, subjectsInUserCollections } from "@/lib/collections";
import { FAVORITE_SUBJECT } from "@/lib/favorites";
import { PRINT_STATUS } from "@/lib/prints";
import { prisma } from "@/lib/prisma";
import { blobberPublicHref } from "@/lib/blobbers";
import {
  CARD_MEDIA_KINDS,
  MEDIA_ASSET_STATUS,
  stickerPreviewUrl,
  stickerTypeFromKinds,
  videoHasAudio,
} from "@/lib/stickers";

export default async function CollectionDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const collection = await prisma.collection.findUnique({
    where: { slug },
    include: {
      user: { select: { username: true, displayName: true } },
      tags: { include: { tag: true } },
      linkedPack: { select: { id: true, slug: true } },
      items: {
        orderBy: [{ sortOrder: "asc" }, { addedAt: "asc" }],
      },
    },
  });
  if (!collection) notFound();

  const reqHeaders = await headers();
  const session = await getSession(
    new Request("http://localhost", { headers: reqHeaders }),
  );
  let viewerId: bigint | null = null;
  const signedIn = !!session?.user?.id;
  if (session?.user?.id) {
    viewerId = BigInt(session.user.id);
  }
  const isOwner = viewerId === collection.userId;

  const stickerIds = collection.items
    .filter((i) => i.subjectType === COLLECTION_ITEM.sticker)
    .map((i) => i.subjectId);
  const sheetIds = collection.items
    .filter((i) => i.subjectType === COLLECTION_ITEM.stickerSheet)
    .map((i) => i.subjectId);
  const packIds = collection.items
    .filter((i) => i.subjectType === COLLECTION_ITEM.stickerPack)
    .map((i) => i.subjectId);

  const [stickers, sheets, packs] = await Promise.all([
    stickerIds.length
      ? prisma.sticker.findMany({
          where: { id: { in: stickerIds } },
          include: {
            createdBy: { select: { username: true, displayName: true } },
            blobber: { select: { id: true, displayName: true, slug: true } },
            media: {
              where: {
                kind: { in: [...CARD_MEDIA_KINDS] },
                status: MEDIA_ASSET_STATUS.ready,
              },
              select: { kind: true, hasAudio: true, mimeType: true },
            },
          },
        })
      : Promise.resolve([]),
    sheetIds.length
      ? prisma.stickerSheet.findMany({
          where: { id: { in: sheetIds } },
          include: {
            createdBy: { select: { username: true, displayName: true } },
            stickers: { select: { stickerId: true } },
          },
        })
      : Promise.resolve([]),
    packIds.length
      ? prisma.stickerPack.findMany({
          where: { id: { in: packIds } },
          include: {
            createdBy: { select: { username: true, displayName: true } },
            sheets: {
              orderBy: { sortOrder: "asc" },
              select: { sheetId: true },
            },
          },
        })
      : Promise.resolve([]),
  ]);

  const stickerMap = new Map(stickers.map((s) => [s.id.toString(), s]));
  const sheetMap = new Map(sheets.map((s) => [s.id.toString(), s]));
  const packMap = new Map(packs.map((p) => [p.id.toString(), p]));

  let favourited = false;
  let favouritedStickerIds = new Set<string>();
  let inCollectionStickerIds = new Set<string>();
  if (viewerId) {
    const [fav, stickerFavs, inColl] = await Promise.all([
      prisma.favorite.findUnique({
        where: {
          userId_subjectType_subjectId: {
            userId: viewerId,
            subjectType: FAVORITE_SUBJECT.collection,
            subjectId: collection.id,
          },
        },
      }),
      prisma.favorite.findMany({
        where: {
          userId: viewerId,
          subjectType: FAVORITE_SUBJECT.sticker,
          subjectId: { in: stickerIds },
        },
        select: { subjectId: true },
      }),
      subjectsInUserCollections(
        viewerId,
        COLLECTION_ITEM.sticker,
        stickerIds,
      ),
    ]);
    favourited = !!fav;
    favouritedStickerIds = new Set(
      stickerFavs.map((f) => f.subjectId.toString()),
    );
    inCollectionStickerIds = inColl;
  }

  const mixedCards = (await resolveCollectionCards(collection.items)).filter(
    (c) =>
      c.subjectType === COLLECTION_ITEM.poster ||
      c.subjectType === COLLECTION_ITEM.clip ||
      c.subjectType === COLLECTION_ITEM.post ||
      c.subjectType === COLLECTION_ITEM.postSlide,
  );

  const signInHref = signInUrl({
    redirectTo: `/collections/${collection.slug}`,
  });
  const canRemove = isOwner && collection.items.length > 1;

  const stickerCards = collection.items
    .filter((i) => i.subjectType === COLLECTION_ITEM.sticker)
    .map((i) => stickerMap.get(i.subjectId.toString()))
    .filter(Boolean)
    .map((s) => ({
      stickerId: s!.id.toString(),
      title: s!.title,
      author: s!.blobber?.displayName ?? "",
      sourceUrl: s!.sourceUrl,
      blobberHref: s!.blobber ? blobberPublicHref(s!.blobber) : null,
      type: stickerTypeFromKinds(s!.media.map((m) => m.kind)),
      href: `/stickers/${s!.slug}`,
      thumbUrl: stickerPreviewUrl(s!.id, s!.media),
      hasAudio: videoHasAudio(s!.media),
      remixHref: `/stickers/${s!.slug}/remix`,
      favourited: favouritedStickerIds.has(s!.id.toString()),
      inCollection: inCollectionStickerIds.has(s!.id.toString()),
      signedIn,
      signInHref,
      showActions: true,
      ...(isOwner
        ? {
            collectionSlug: collection.slug,
            canRemoveFromCollection: canRemove,
          }
        : {}),
    }));

  const readySheets = sheets.filter((s) => s.status === PRINT_STATUS.ready);
  const linkedPackId = collection.linkedPack?.id.toString() ?? null;
  const readyPacks = packs.filter((p) => p.status === PRINT_STATUS.ready);
  const combinePacks = readyPacks.filter(
    (p) => p.id.toString() !== linkedPackId,
  );

  return (
    <section className="mx-auto max-w-7xl px-5 pb-20 pt-6 sm:px-8 sm:pt-8">
      <BackLink href="/collections" label="Collections" />

      <div className="mt-6 flex flex-col gap-8 sm:flex-row sm:items-center sm:gap-12">
        <MorphTarget
          name={`collection-${collection.slug}`}
          className="w-44 shrink-0 sm:w-56 lg:w-72"
        >
          <CollectionCollage
            urls={[
              ...stickerCards.map((s) => s.thumbUrl),
              ...mixedCards.map((c) => c.thumbUrl),
            ]
              .filter((u): u is string => !!u)
              .slice(0, 5)}
            seed={collection.id.toString()}
            alt=""
          />
        </MorphTarget>
        <div className="min-w-0 flex-1">
          <h1 className="name-title">
            {collection.name}
          </h1>
          <p className="mt-2 text-sm text-secondary">
            by {collection.user.displayName || collection.user.username} ·{" "}
            {collection.items.length}/60
          </p>

          {collection.description ? (
            <p className="mt-4 max-w-2xl text-sm leading-relaxed text-secondary">
              {collection.description}
            </p>
          ) : null}

          {collection.tags.length > 0 ? (
            <ul className="mt-6 flex flex-wrap gap-2">
              {collection.tags.map(({ tag }) => (
                <li
                  key={tag.id.toString()}
                  className="rounded-full bg-surface px-3 py-1 text-xs text-secondary"
                >
                  {tag.name}
                </li>
              ))}
            </ul>
          ) : null}

          <div className="mt-6 flex flex-wrap gap-3">
            <FavouriteButton
              subjectType={FAVORITE_SUBJECT.collection}
              subjectId={collection.id.toString()}
              initialFavourited={favourited}
              initialLikesCount={Number(collection.likesCount)}
              signedIn={signedIn}
              signInHref={signInHref}
              variant="pill"
            />
            <Link
              href={`/collections/${collection.slug}/whatsapp`}
              className="btn btn-quiet"
            >
              <MessageCircle className="h-4 w-4" strokeWidth={1.75} aria-hidden />
              WhatsApp pack
            </Link>
            {isOwner ? (
              <CollectionDetailActions
                slug={collection.slug}
                name={collection.name}
                description={collection.description ?? ""}
                tags={collection.tags.map(({ tag }) => tag.name).join(", ")}
              />
            ) : null}
            <CollectionPrintActions
              collectionSlug={collection.slug}
              stickerIds={stickerIds.map((id) => id.toString())}
              sheetIds={readySheets.map((s) => s.id.toString())}
              packIds={combinePacks.map((p) => p.id.toString())}
              packSheetIds={combinePacks.flatMap((p) =>
                p.sheets.map((ps) => ps.sheetId.toString()),
              )}
              linkedPackSlug={collection.linkedPack?.slug ?? null}
              canManagePack={isOwner}
              signedIn={signedIn}
              signInHref={signInHref}
            />
          </div>
        </div>
      </div>

      {readySheets.length > 0 || readyPacks.length > 0 ? (
        <div className="mt-14 grid grid-cols-2 gap-x-5 gap-y-8 sm:grid-cols-3 sm:gap-x-8 lg:grid-cols-5">
          {readySheets.map((s) => (
            <div
              key={s.id.toString()}
              className="group relative"
            >
              <Link href={`/prints/sheets/${s.slug}`} className="block">
                <PrintPaper src={`/api/sheets/${s.id}/media/png`} />
                <p className="truncate px-1 pt-4 text-sm font-semibold">
                  {s.name}
                </p>
              </Link>
              {isOwner ? (
                <RemoveFromCollectionButton
                  collectionSlug={collection.slug}
                  subjectType={COLLECTION_ITEM.stickerSheet}
                  subjectId={s.id.toString()}
                  canRemove={canRemove}
                />
              ) : null}
            </div>
          ))}
          {readyPacks.map((p) => (
            <div
              key={p.id.toString()}
              className="group relative"
            >
              <Link href={`/prints/packs/${p.slug}`} className="block">
                <PrintPaper src={`/api/packs/${p.id}/media/png`} />
                <p className="truncate px-1 pt-4 text-sm font-semibold">
                  {p.name}
                </p>
              </Link>
              {isOwner ? (
                <RemoveFromCollectionButton
                  collectionSlug={collection.slug}
                  subjectType={COLLECTION_ITEM.stickerPack}
                  subjectId={p.id.toString()}
                  canRemove={canRemove}
                />
              ) : null}
            </div>
          ))}
        </div>
      ) : null}

      <div className="mt-14">
        <StickerGrid items={stickerCards} />
      </div>
      {mixedCards.length ? (
        <div className="mt-14">
          <LibraryGrid
            items={mixedCards.map((c) => ({
              id: c.id,
              title: c.title,
              href: c.href,
              thumbUrl: c.thumbUrl,
              author: c.author,
              blobberHref: c.blobberHref,
              subjectType:
                c.subjectType === COLLECTION_ITEM.poster
                  ? FAVORITE_SUBJECT.poster
                  : c.subjectType === COLLECTION_ITEM.clip
                    ? FAVORITE_SUBJECT.clip
                    : c.subjectType === COLLECTION_ITEM.postSlide
                      ? COLLECTION_ITEM.postSlide
                      : FAVORITE_SUBJECT.post,
              kindLabel: c.type,
              signedIn,
              signInHref,
              showActions: true,
            }))}
          />
        </div>
      ) : null}
    </section>
  );
}
