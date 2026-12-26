import { LandingCmsForm } from "@/components/landing-cms-form";
import { MODERATION_STATUS } from "@/lib/moderation";
import { PRINT_STATUS } from "@/lib/prints";
import { prisma } from "@/lib/prisma";
import { requireSuperadmin } from "@/lib/require-user";
import { PROCESSING_STATUS, VISIBILITY } from "@/lib/stickers";

export default async function ProfileLandingPage() {
  await requireSuperadmin();

  const [config, categories, stickers, sheets, posters, clips, posts] = await Promise.all([
    prisma.landingConfig.findUnique({ where: { key: "default" } }),
    prisma.category.findMany({
      where: { parentId: null },
      orderBy: { sortOrder: "asc" },
      select: { id: true, name: true, slug: true },
    }),
    prisma.sticker.findMany({
      where: {
        visibility: VISIBILITY.public,
        moderationStatus: MODERATION_STATUS.approved,
        processingStatus: PROCESSING_STATUS.ready,
      },
      orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
      take: 200,
      select: { id: true, title: true, slug: true },
    }),
    prisma.stickerSheet.findMany({
      where: { status: PRINT_STATUS.ready },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: { id: true, name: true, slug: true },
    }),
    prisma.poster.findMany({
      where: {
        visibility: VISIBILITY.public,
        moderationStatus: MODERATION_STATUS.approved,
        processingStatus: PROCESSING_STATUS.ready,
      },
      orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
      take: 200,
      select: { id: true, title: true, slug: true },
    }),
    prisma.clip.findMany({
      where: {
        visibility: VISIBILITY.public,
        moderationStatus: MODERATION_STATUS.approved,
        processingStatus: PROCESSING_STATUS.ready,
      },
      orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
      take: 200,
      select: { id: true, title: true, slug: true },
    }),
    prisma.post.findMany({
      where: {
        visibility: VISIBILITY.public,
        moderationStatus: MODERATION_STATUS.approved,
        processingStatus: PROCESSING_STATUS.ready,
      },
      orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
      take: 200,
      select: { id: true, title: true, slug: true },
    }),
  ]);

  return (
    <div>
      <h1 className="section-title">Landing</h1>
      <p className="mt-1 text-sm text-secondary">
        Curate the home page&apos;s stickers, posters, clips, categories and
        sheets. Leave a list empty to keep the automatic choice.
      </p>
      <div className="mt-8">
        <LandingCmsForm
          initialFeaturedIds={(config?.featuredStickerIds ?? []).map(String)}
          initialCategoryIds={(config?.categoryIds ?? []).map(String)}
          initialSheetIds={(config?.featuredSheetIds ?? []).map(String)}
          initialPosterIds={(config?.featuredPosterIds ?? []).map(String)}
          initialClipIds={config?.featuredClipIds ?? []}
          posters={posters.map((s) => ({
            id: s.id.toString(),
            title: s.title,
            slug: s.slug,
          }))}
          clips={[
            ...clips.map((s) => ({
              id: `clip:${s.id.toString()}`,
              title: s.title,
              slug: s.slug,
            })),
            ...posts.map((s) => ({
              id: `post:${s.id.toString()}`,
              title: `${s.title} (post)`,
              slug: s.slug,
            })),
          ]}
          sheets={sheets.map((s) => ({
            id: s.id.toString(),
            name: s.name,
            slug: s.slug,
          }))}
          categories={categories.map((c) => ({
            id: c.id.toString(),
            name: c.name,
            slug: c.slug,
          }))}
          stickers={stickers.map((s) => ({
            id: s.id.toString(),
            title: s.title,
            slug: s.slug,
          }))}
        />
      </div>
    </div>
  );
}
