import { headers } from "next/headers";
import { AppDownloads } from "@/components/home/app-downloads";
import { Categories } from "@/components/home/categories";
import { Featured } from "@/components/home/featured";
import { Hero } from "@/components/home/hero";
import { MemberCta } from "@/components/home/member-cta";
import { PrintsCta } from "@/components/home/prints-cta";
import { SearchUpsell } from "@/components/home/search-upsell";
import { getSession } from "@/lib/auth";
import {
  canUseSearchMode,
  defaultSearchMode,
  type CapabilityUser,
} from "@/lib/capabilities";
import { HOME_SHEETS, homeSheetIds } from "@/lib/landing";
import { MODERATION_STATUS } from "@/lib/moderation";
import { prisma } from "@/lib/prisma";
import { PRINT_STATUS } from "@/lib/prints";
import { blobberPublicHref } from "@/lib/blobbers";
import {
  PROCESSING_STATUS,
  VISIBILITY,
  stickerPreviewUrl,
  stickerTypeFromKinds,
  videoHasAudio,
} from "@/lib/stickers";
import { DEFAULT_APP_GROUP_KEY } from "@/modules/app-version";

const stickerCardSelect = {
  createdBy: { select: { displayName: true, username: true } },
  blobber: { select: { id: true, displayName: true, slug: true } },
  media: { select: { kind: true, status: true, hasAudio: true, mimeType: true } },
} as const;

export default async function HomePage() {
  const reqHeaders = await headers();
  const [session, landing, autoCategories, autoStickers, publicAppGroup, latestSheets] =
    await Promise.all([
      getSession(new Request("http://localhost", { headers: reqHeaders })),
      prisma.landingConfig.findUnique({ where: { key: "default" } }),
      prisma.category.findMany({
        where: { parentId: null },
        orderBy: { sortOrder: "asc" },
        take: 6,
      }),
      prisma.sticker.findMany({
        where: {
          visibility: VISIBILITY.public,
          moderationStatus: MODERATION_STATUS.approved,
          processingStatus: PROCESSING_STATUS.ready,
        },
        orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
        take: 7,
        include: stickerCardSelect,
      }),
      prisma.appGroup.findUnique({
        where: { key: DEFAULT_APP_GROUP_KEY },
        select: {
          androidStoreUrl: true,
          iosStoreUrl: true,
          githubUrl: true,
          androidApkObjectId: true,
          iosIpaObjectId: true,
        },
      }),
      prisma.stickerSheet.findMany({
        where: { status: PRINT_STATUS.ready },
        orderBy: { createdAt: "desc" },
        take: HOME_SHEETS,
        select: { id: true },
      }),
    ]);

  const capUser: CapabilityUser | null = session?.user?.id
    ? {
        role: session.user.role ?? "user",
        accountStatus: session.user.accountStatus ?? "active",
      }
    : null;

  let categories = autoCategories;
  if (landing?.categoryIds.length) {
    const curated = await prisma.category.findMany({
      where: { id: { in: landing.categoryIds } },
    });
    const byId = new Map(curated.map((c) => [c.id.toString(), c]));
    categories = landing.categoryIds
      .map((id) => byId.get(id.toString()))
      .filter((c): c is (typeof curated)[number] => !!c);
  }

  let stickers = autoStickers;
  if (landing?.featuredStickerIds.length) {
    const curated = await prisma.sticker.findMany({
      where: {
        id: { in: landing.featuredStickerIds },
        visibility: VISIBILITY.public,
        moderationStatus: MODERATION_STATUS.approved,
        processingStatus: PROCESSING_STATUS.ready,
      },
      include: stickerCardSelect,
    });
    const byId = new Map(curated.map((s) => [s.id.toString(), s]));
    stickers = landing.featuredStickerIds
      .map((id) => byId.get(id.toString()))
      .filter((s): s is (typeof curated)[number] => !!s);
  }

  const chosenSheetIds = landing?.featuredSheetIds ?? [];
  const chosenSheets = chosenSheetIds.length
    ? await prisma.stickerSheet.findMany({
        where: { id: { in: chosenSheetIds }, status: PRINT_STATUS.ready },
        select: { id: true },
      })
    : [];
  const sheetIds = homeSheetIds(chosenSheetIds, chosenSheets, latestSheets);

  const user = session?.user
    ? {
        name: session.user.name,
        displayName: session.user.displayName,
        role: session.user.role,
      }
    : null;

  const popular = categories.slice(0, 4).map((c) => c.name);
  const searchMode = defaultSearchMode(capUser);
  const showCamera = canUseSearchMode(capUser, "visual");

  return (
    <>
      <Hero
        popular={popular}
        searchMode={searchMode}
        showCamera={showCamera}
      />
      <Featured
        stickers={stickers.map((s) => ({
          stickerId: s.id.toString(),
          title: s.title,
          author: s.blobber?.displayName ?? "",
          sourceUrl: s.sourceUrl,
          blobberHref: s.blobber ? blobberPublicHref(s.blobber) : null,
          type: stickerTypeFromKinds(s.media.map((m) => m.kind)),
          href: `/stickers/${s.slug}`,
          thumbUrl: stickerPreviewUrl(s.id, s.media),
          hasAudio: videoHasAudio(s.media),
        }))}
      />
      <Categories
        categories={categories.map((c) => ({ name: c.name, slug: c.slug }))}
      />
      <PrintsCta previews={sheetIds.map((id) => `/api/sheets/${id}/media/png`)} />
      <SearchUpsell user={user} />
      <AppDownloads
        androidStoreUrl={publicAppGroup?.androidStoreUrl ?? null}
        iosStoreUrl={publicAppGroup?.iosStoreUrl ?? null}
        hasAndroidApk={!!publicAppGroup?.androidApkObjectId}
        hasIosIpa={!!publicAppGroup?.iosIpaObjectId}
        githubUrl={publicAppGroup?.githubUrl ?? null}
      />
      <MemberCta user={user} />
    </>
  );
}
