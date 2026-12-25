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
import { enqueueSheetEncode } from "@/lib/print-encode";
import { PRINT_STATUS } from "@/lib/prints";
import { prisma } from "@/lib/prisma";

export default async function SheetDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const sheet = await prisma.stickerSheet.findUnique({
    where: { slug },
    include: {
      createdBy: { select: { username: true, displayName: true } },
      stickers: { select: { stickerId: true } },
    },
  });
  if (!sheet) notFound();

  // Recovery: fire-and-forget jobs lost on deploy leave rows pending forever
  if (sheet.status === PRINT_STATUS.pending) {
    enqueueSheetEncode(sheet.id);
  }

  const reqHeaders = await headers();
  const session = await getSession(
    new Request("http://localhost", { headers: reqHeaders }),
  );
  const viewerId = session?.user?.id ? BigInt(session.user.id) : null;
  const isCreator = viewerId === sheet.createdById;

  if (sheet.status !== PRINT_STATUS.ready && !isCreator) {
    notFound();
  }

  let favourited = false;
  let inCollection = false;
  if (viewerId) {
    const fav = await prisma.favorite.findUnique({
      where: {
        userId_subjectType_subjectId: {
          userId: viewerId,
          subjectType: FAVORITE_SUBJECT.stickerSheet,
          subjectId: sheet.id,
        },
      },
    });
    favourited = !!fav;
    inCollection = await isInUserCollection(
      viewerId,
      COLLECTION_ITEM.stickerSheet,
      sheet.id,
    );
  }

  const signInHref = signInUrl({
    redirectTo: `/prints/sheets/${sheet.slug}`,
  });
  const ready = sheet.status === PRINT_STATUS.ready;

  return (
    <section className="mx-auto max-w-7xl px-5 pb-20 pt-6 sm:px-8 sm:pt-8">
      <PrintPendingRefresh active={sheet.status === PRINT_STATUS.pending} />
      <BackLink href="/prints" label="Prints" />

      <div className="mt-6 grid gap-10 lg:grid-cols-2 lg:gap-16">
        <MorphTarget
          name={`print-${FAVORITE_SUBJECT.stickerSheet}-${sheet.id}`}
          className="mx-auto w-full max-w-md lg:sticky lg:top-28 lg:self-start"
        >
          <PrintPaper
            src={ready && sheet.pngGlassObjectId ? `/api/sheets/${sheet.id}/media/png` : null}
            alt={sheet.name}
            note={
              sheet.status === PRINT_STATUS.failed
                ? sheet.errorMessage ?? "Encode failed"
                : "Generating sheet…"
            }
          />
        </MorphTarget>

        <div>
          <h1 className="name-title">
            {sheet.name}
          </h1>
          <p className="mt-2 text-sm text-secondary">
            by {sheet.createdBy.displayName || sheet.createdBy.username} ·{" "}
            {sheet.stickers.length} stickers · {sheet.status}
          </p>
          {sheet.description ? (
            <p className="mt-4 text-sm leading-6">{sheet.description}</p>
          ) : null}

          <div className="mt-6 flex flex-wrap gap-2">
            <FavouriteButton
              subjectType={FAVORITE_SUBJECT.stickerSheet}
              subjectId={sheet.id.toString()}
              initialFavourited={favourited}
              initialLikesCount={Number(sheet.likesCount)}
              signedIn={!!viewerId}
              signInHref={signInHref}
              variant="pill"
            />
            <AddToCollectionButton
              subjectType={COLLECTION_ITEM.stickerSheet}
              subjectId={sheet.id.toString()}
              initialInCollection={inCollection}
              signedIn={!!viewerId}
              signInHref={signInHref}
              variant="pill"
            />
          </div>

          <PrintDownloadButtons
            id={sheet.id.toString()}
            slug={sheet.slug}
            kind="sheets"
            ready={ready}
          />

          {isCreator && sheet.status === PRINT_STATUS.failed ? (
            <PrintFailedActions kind="sheets" id={sheet.id.toString()} />
          ) : null}
        </div>
      </div>

      <PrintStickersInfiniteGrid
        endpoint={`/api/sheets/${sheet.id}/stickers`}
        title="Stickers on this sheet"
      />
    </section>
  );
}
