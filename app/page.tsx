import { headers } from "next/headers";
import { AppDownloads } from "@/components/home/app-downloads";
import { Categories } from "@/components/home/categories";
import { Featured } from "@/components/home/featured";
import { FeaturedLibrary } from "@/components/home/featured-library";
import type { LibraryCardProps } from "@/components/library-card";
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
import {
  HOME_CLIPS,
  HOME_POSTERS,
  HOME_SHEETS,
  homeClipRefs,
  homeFeaturedIds,
  homeSheetIds,
  parseHomeClipRef,
} from "@/lib/landing";
import { FAVORITE_SUBJECT } from "@/lib/favorites";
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
  const [
    session,
    landing,
    autoCategories,
    autoStickers,
    publicAppGroup,
    latestSheets,
    latestPosters,
    latestClips,
    latestPosts,
  ] = await Promise.all([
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
      prisma.poster.findMany({
        where: {
          visibility: VISIBILITY.public,
          moderationStatus: MODERATION_STATUS.approved,
          processingStatus: PROCESSING_STATUS.ready,
        },
        orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
        take: HOME_POSTERS,
        include: {
          blobber: { select: { id: true, displayName: true, slug: true } },
        },
      }),
      prisma.clip.findMany({
        where: {
          visibility: VISIBILITY.public,
          moderationStatus: MODERATION_STATUS.approved,
          processingStatus: PROCESSING_STATUS.ready,
        },
        orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
        take: HOME_CLIPS,
        include: {
          blobber: { select: { id: true, displayName: true, slug: true } },
        },
      }),
      prisma.post.findMany({
        where: {
          visibility: VISIBILITY.public,
          moderationStatus: MODERATION_STATUS.approved,
          processingStatus: PROCESSING_STATUS.ready,
        },
        orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
        take: HOME_CLIPS,
        include: {
          blobber: { select: { id: true, displayName: true, slug: true } },
          slides: { orderBy: { sortOrder: "asc" }, take: 1 },
        },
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

  const chosenPosterIds = landing?.featuredPosterIds ?? [];
  const chosenPosters = chosenPosterIds.length
    ? await prisma.poster.findMany({
        where: {
          id: { in: chosenPosterIds },
          visibility: VISIBILITY.public,
          moderationStatus: MODERATION_STATUS.approved,
          processingStatus: PROCESSING_STATUS.ready,
        },
        include: {
          blobber: { select: { id: true, displayName: true, slug: true } },
        },
      })
    : [];
  const posterIds = homeFeaturedIds(
    chosenPosterIds,
    chosenPosters,
    latestPosters,
    HOME_POSTERS,
  );
  const posterById = new Map(
    [...chosenPosters, ...latestPosters].map((p) => [p.id.toString(), p]),
  );
  const featuredPosters = posterIds
    .map((id) => posterById.get(id.toString()))
    .filter((p): p is (typeof latestPosters)[number] => !!p);

  const latestClipRefs = [
    ...latestClips.map((c) => ({
      kind: "clip" as const,
      id: c.id,
      sort: (c.publishedAt ?? c.createdAt).getTime(),
    })),
    ...latestPosts.map((p) => ({
      kind: "post" as const,
      id: p.id,
      sort: (p.publishedAt ?? p.createdAt).getTime(),
    })),
  ].sort((a, b) => b.sort - a.sort);
  const chosenClipRefs = landing?.featuredClipIds ?? [];
  const chosenClipRows = chosenClipRefs.length
    ? await Promise.all([
        prisma.clip.findMany({
          where: {
            id: {
              in: chosenClipRefs
                .map(parseHomeClipRef)
                .filter((r) => r?.kind === "clip")
                .map((r) => r!.id),
            },
            visibility: VISIBILITY.public,
            moderationStatus: MODERATION_STATUS.approved,
            processingStatus: PROCESSING_STATUS.ready,
          },
          include: {
            blobber: { select: { id: true, displayName: true, slug: true } },
          },
        }),
        prisma.post.findMany({
          where: {
            id: {
              in: chosenClipRefs
                .map(parseHomeClipRef)
                .filter((r) => r?.kind === "post")
                .map((r) => r!.id),
            },
            visibility: VISIBILITY.public,
            moderationStatus: MODERATION_STATUS.approved,
            processingStatus: PROCESSING_STATUS.ready,
          },
          include: {
            blobber: { select: { id: true, displayName: true, slug: true } },
            slides: { orderBy: { sortOrder: "asc" }, take: 1 },
          },
        }),
      ])
    : [[], []];
  const usableClipRefs = [
    ...chosenClipRows[0].map((c) => ({ kind: "clip" as const, id: c.id })),
    ...chosenClipRows[1].map((p) => ({ kind: "post" as const, id: p.id })),
  ];
  const clipRefs = homeClipRefs(
    chosenClipRefs,
    usableClipRefs,
    latestClipRefs,
    HOME_CLIPS,
  );
  const clipById = new Map(
    [...chosenClipRows[0], ...latestClips].map((c) => [c.id.toString(), c]),
  );
  const postById = new Map(
    [...chosenClipRows[1], ...latestPosts].map((p) => [p.id.toString(), p]),
  );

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
      <FeaturedLibrary
        title="Featured posters"
        copy="Wallpapers in the ratios people actually hang."
        href="/posters"
        items={featuredPosters.map((p) => ({
          id: p.id.toString(),
          title: p.title,
          href: `/posters/${p.slug}`,
          thumbUrl: `/api/posters/${p.id}/media/thumbnail`,
          author: p.blobber?.displayName ?? "",
          blobberHref: p.blobber ? blobberPublicHref(p.blobber) : null,
          subjectType: FAVORITE_SUBJECT.poster,
        }))}
      />
      <FeaturedLibrary
        title="Featured clips"
        copy="Native-ratio videos and still posts."
        href="/clips"
        items={clipRefs.flatMap((ref): LibraryCardProps[] => {
          if (ref.kind === "clip") {
            const c = clipById.get(ref.id.toString());
            if (!c) return [];
            return [
              {
                id: c.id.toString(),
                title: c.title,
                href: `/clips/${c.slug}`,
                thumbUrl: `/api/clips/${c.id}/media/thumbnail` as string | null,
                author: c.blobber?.displayName ?? "",
                blobberHref: c.blobber ? blobberPublicHref(c.blobber) : null,
                subjectType: FAVORITE_SUBJECT.clip,
                kindLabel: "Video",
              },
            ];
          }
          const p = postById.get(ref.id.toString());
          if (!p) return [];
          return [
            {
              id: p.id.toString(),
              title: p.title,
              href: `/posts/${p.slug}`,
              thumbUrl: p.slides[0]
                ? `/api/posts/${p.id}/slides/${p.slides[0].id}/media/thumbnail`
                : null,
              author: p.blobber?.displayName ?? "",
              blobberHref: p.blobber ? blobberPublicHref(p.blobber) : null,
              subjectType: FAVORITE_SUBJECT.post,
              kindLabel: "Post",
            },
          ];
        })}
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
