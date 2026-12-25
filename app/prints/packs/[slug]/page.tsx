import Link from "next/link";
import { MorphTarget } from "@/components/morph";
import { PrintPaper } from "@/components/print-paper";
import { BackLink } from "@/components/back-link";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { AddToCollectionButton } from "@/components/add-to-collection-button";
import { FavouriteButton } from "@/components/favourite-button";
import { PrintDownloadButtons } from "@/components/print-download-buttons";
import { PrintFailedActions } from "@/components/print-failed-actions";
import { PrintPendingRefresh } from "@/components/print-pending-refresh";
import { PrintStickersInfiniteGrid } from "@/components/print-stickers-infinite-grid";
import { getSession, signInUrl } from "@/lib/auth";
import { COLLECTION_ITEM, isInUserCollection } from "@/lib/collections";
import { FAVORITE_SUBJECT } from "@/lib/favorites";
import { enqueuePackEncode } from "@/lib/print-encode";
import { PRINT_STATUS, serializeSheet } from "@/lib/prints";
import { prisma } from "@/lib/prisma";

export default async function PackDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const pack = await prisma.stickerPack.findUnique({
    where: { slug },
    include: {
      createdBy: { select: { username: true, displayName: true } },
      sourceCollection: { select: { slug: true, name: true } },
      sheets: {
        orderBy: { sortOrder: "asc" },
        include: {
          sheet: {
            include: {
              createdBy: { select: { username: true, displayName: true } },
              stickers: { select: { stickerId: true } },
            },
          },
        },
      },
    },
  });
  if (!pack) notFound();

  if (pack.status === PRINT_STATUS.pending) {
    enqueuePackEncode(pack.id);
  }

  const reqHeaders = await headers();
  const session = await getSession(
    new Request("http://localhost", { headers: reqHeaders }),
  );
  const viewerId = session?.user?.id ? BigInt(session.user.id) : null;
  const isCreator = viewerId === pack.createdById;

  if (pack.status !== PRINT_STATUS.ready && !isCreator) {
    notFound();
  }

  let favourited = false;
  let inCollection = false;
  if (viewerId) {
    const fav = await prisma.favorite.findUnique({
      where: {
        userId_subjectType_subjectId: {
          userId: viewerId,
          subjectType: FAVORITE_SUBJECT.stickerPack,
          subjectId: pack.id,
        },
      },
    });
    favourited = !!fav;
    inCollection = await isInUserCollection(
      viewerId,
      COLLECTION_ITEM.stickerPack,
      pack.id,
    );
  }

  const signInHref = signInUrl({
    redirectTo: `/prints/packs/${pack.slug}`,
  });
  const ready = pack.status === PRINT_STATUS.ready;

  return (
    <section className="mx-auto max-w-7xl px-5 pb-20 pt-6 sm:px-8 sm:pt-8">
      <PrintPendingRefresh active={pack.status === PRINT_STATUS.pending} />
      <BackLink href="/prints" label="Prints" />

      <div className="mt-6 grid gap-10 lg:grid-cols-2 lg:gap-16">
        <MorphTarget
          name={`print-${FAVORITE_SUBJECT.stickerPack}-${pack.id}`}
          className="mx-auto w-full max-w-md lg:sticky lg:top-28 lg:self-start"
        >
          <PrintPaper
            src={ready ? `/api/packs/${pack.id}/media/png` : null}
            alt={pack.name}
            note={
              pack.status === PRINT_STATUS.failed
                ? pack.errorMessage ?? "Encode failed"
                : "Generating pack…"
            }
          />
        </MorphTarget>

        <div>
          <h1 className="name-title">
            {pack.name}
          </h1>
          <p className="mt-2 text-sm text-secondary">
            by {pack.createdBy.displayName || pack.createdBy.username} ·{" "}
            {pack.sheets.length} sheets · {pack.status}
          </p>
          {pack.description ? (
            <p className="mt-4 text-sm leading-6">{pack.description}</p>
          ) : null}

          <div className="mt-6 flex flex-wrap gap-2">
            <FavouriteButton
              subjectType={FAVORITE_SUBJECT.stickerPack}
              subjectId={pack.id.toString()}
              initialFavourited={favourited}
              initialLikesCount={Number(pack.likesCount)}
              signedIn={!!viewerId}
              signInHref={signInHref}
              variant="pill"
            />
            <AddToCollectionButton
              subjectType={COLLECTION_ITEM.stickerPack}
              subjectId={pack.id.toString()}
              initialInCollection={inCollection}
              signedIn={!!viewerId}
              signInHref={signInHref}
              variant="pill"
            />
            {pack.sourceCollection ? (
              <Link
                href={`/collections/${pack.sourceCollection.slug}`}
                className="btn btn-quiet"
              >
                Go to Collection
              </Link>
            ) : null}
          </div>

          <PrintDownloadButtons
            id={pack.id.toString()}
            slug={pack.slug}
            kind="packs"
            ready={ready}
          />

          {isCreator && pack.status === PRINT_STATUS.failed ? (
            <PrintFailedActions kind="packs" id={pack.id.toString()} />
          ) : null}

          <div className="mt-8">
            <h2 className="text-sm font-semibold">Sheets in this pack</h2>
            <ul className="mt-3 space-y-2">
              {pack.sheets.map(({ sheet }) => {
                const s = serializeSheet(sheet);
                return (
                  <li key={s.id}>
                    <Link
                      href={s.href}
                      className="text-sm font-semibold text-pink-text hover:underline"
                    >
                      {s.name}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </div>

      <PrintStickersInfiniteGrid
        endpoint={`/api/packs/${pack.id}/stickers`}
        title="Stickers in this pack"
      />
    </section>
  );
}
