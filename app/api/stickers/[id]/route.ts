import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { getSession } from "@/lib/auth";
import { blobberPublicHref } from "@/lib/blobbers";
import { canManageAdmins, canModerate } from "@/lib/capabilities";
import { FAVORITE_SUBJECT } from "@/lib/favorites";
import { findByIdOrSlug } from "@/lib/id-or-slug";
import {
  MODERATION_ACTION,
  MODERATION_STATUS,
  MODERATION_SUBJECT,
  recordModerationEvent,
} from "@/lib/moderation";
import { syncStickerSearch } from "@/lib/search/sync";
import { prisma } from "@/lib/prisma";
import { SEARCH_META_STATUS } from "@/lib/search/constants";
import { purgeSticker } from "@/lib/sticker-reject";
import {
  canAccessSticker,
  canOwnerEditSticker,
  isStickerEditor,
  normalizeTagName,
  stickerTypeFromKinds,
  tagSlug,
  VISIBILITIES,
  type Visibility,
} from "@/lib/stickers";
import { parseBlobberAttributionInput } from "@/lib/blobbers";

async function sessionUser() {
  const reqHeaders = await headers();
  const session = await getSession(
    new Request("http://localhost", { headers: reqHeaders }),
  );
  if (!session?.user?.id) return null;
  return prisma.user.findUnique({ where: { id: BigInt(session.user.id) } });
}

/** Sticker detail for non-Next clients (Flutter). `id` may be a slug. */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const user = await sessionUser();
  const isAdmin = !!(
    user &&
    canModerate({ role: user.role, accountStatus: user.accountStatus })
  );

  const sticker = await findByIdOrSlug(id, (where) => prisma.sticker.findUnique({
    where,
    include: {
      createdBy: { select: { username: true, displayName: true } },
      blobber: { select: { id: true, displayName: true, slug: true, userId: true } },
      category: { select: { id: true, name: true, slug: true } },
      tags: { include: { tag: { select: { name: true, slug: true } } } },
      media: {
        select: {
          kind: true,
          status: true,
          mimeType: true,
          width: true,
          height: true,
          hasAudio: true,
        },
      },
      remixedFrom: {
        select: {
          id: true,
          slug: true,
          title: true,
          visibility: true,
          moderationStatus: true,
          processingStatus: true,
          uploadedById: true,
          createdById: true,
        },
      },
    },
  }));
  if (!sticker) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  if (
    !canAccessSticker(
      { ...sticker, blobberUserId: sticker.blobber?.userId ?? null },
      { viewerId: user?.id ?? null, isAdmin },
    )
  ) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const viewer = { viewerId: user?.id ?? null, isAdmin };
  const isEditor =
    !!user &&
    isStickerEditor(sticker, user.id, sticker.blobber?.userId ?? null);
  const favourite = user
    ? await prisma.favorite.findUnique({
        where: {
          userId_subjectType_subjectId: {
            userId: user.id,
            subjectType: FAVORITE_SUBJECT.sticker,
            subjectId: sticker.id,
          },
        },
      })
    : null;
  const parent = sticker.remixedFrom;

  return NextResponse.json({
    id: String(sticker.id),
    favourited: !!favourite,
    /** Who may edit. Saving still needs a status that allows it. */
    canEdit: isEditor || isAdmin,
    /** Hidden when the viewer can't open the original. */
    remixedFrom:
      parent && canAccessSticker(parent, viewer)
        ? { id: String(parent.id), slug: parent.slug, title: parent.title }
        : null,
    title: sticker.title,
    slug: sticker.slug,
    description: sticker.description,
    visibility: sticker.visibility,
    moderationStatus: sticker.moderationStatus,
    moderationNote: sticker.moderationNote,
    processingStatus: sticker.processingStatus,
    sourceUrl: sticker.sourceUrl,
    likesCount: String(sticker.likesCount),
    type: stickerTypeFromKinds(sticker.media.map((m) => m.kind)),
    author: sticker.blobber?.displayName ?? sticker.createdBy.displayName,
    username: sticker.createdBy.username,
    blobberId: sticker.blobber ? String(sticker.blobber.id) : null,
    blobberHref: sticker.blobber
      ? blobberPublicHref(sticker.blobber)
      : null,
    category: sticker.category
      ? {
          id: String(sticker.category.id),
          name: sticker.category.name,
          slug: sticker.category.slug,
        }
      : null,
    tags: sticker.tags.map((t) => ({
      name: t.tag.name,
      slug: t.tag.slug,
    })),
    media: sticker.media.map((m) => ({
      kind: m.kind,
      status: m.status,
      mimeType: m.mimeType,
      width: m.width,
      height: m.height,
      hasAudio: m.hasAudio,
      url: `/api/stickers/${sticker.id}/media/${m.kind}`,
    })),
  });
}

/** Metadata-only edit. No media replacement. */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const user = await sessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const isAdmin = canModerate({
    role: user.role,
    accountStatus: user.accountStatus,
  });

  const sticker = await findByIdOrSlug(id, (where) =>
    prisma.sticker.findUnique({
      where,
      include: { blobber: { select: { userId: true } } },
    }),
  );
  if (!sticker) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const isEditor = isStickerEditor(
    sticker,
    user.id,
    sticker.blobber?.userId ?? null,
  );
  if (
    !isEditor &&
    !(
      isAdmin &&
      canAccessSticker(
        { ...sticker, blobberUserId: sticker.blobber?.userId ?? null },
        { viewerId: user.id, isAdmin: true },
      )
    )
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (!canOwnerEditSticker(sticker.moderationStatus)) {
    return NextResponse.json(
      { error: "Sticker is awaiting review and cannot be edited" },
      { status: 409 },
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const title =
    typeof body.title === "string" ? body.title.trim().slice(0, 200) : null;
  if (title !== null && !title) {
    return NextResponse.json({ error: "Title required" }, { status: 400 });
  }

  const description =
    typeof body.description === "string" ? body.description.trim() || null : undefined;

  const visibilityRaw =
    typeof body.visibility === "string" ? body.visibility.trim() : undefined;
  let visibility: Visibility | undefined;
  if (visibilityRaw !== undefined) {
    if (!VISIBILITIES.includes(visibilityRaw as Visibility)) {
      return NextResponse.json({ error: "Invalid visibility" }, { status: 400 });
    }
    visibility = visibilityRaw as Visibility;
  }

  let categoryId: bigint | null | undefined;
  if ("categoryId" in body) {
    const raw = body.categoryId;
    if (raw === null || raw === "") {
      categoryId = null;
    } else {
      const cat = await prisma.category.findUnique({
        where: { id: BigInt(String(raw)) },
      });
      if (!cat) {
        return NextResponse.json({ error: "Invalid category" }, { status: 400 });
      }
      categoryId = cat.id;
    }
  }

  const tagsRaw = typeof body.tags === "string" ? body.tags : undefined;
  const tagNames =
    tagsRaw !== undefined
      ? tagsRaw
          .split(/[,#\n]+/)
          .map((t) => t.trim())
          .filter(Boolean)
          .slice(0, 20)
      : undefined;

  let blobberId: bigint | null | undefined;
  let sourceUrl: string | null | undefined;
  if (typeof body.attributionMode === "string") {
    const attribution = await parseBlobberAttributionInput({
      mode: body.attributionMode,
      blobberId: typeof body.blobberId === "string" ? body.blobberId : "",
      blobberDisplayName:
        typeof body.blobberDisplayName === "string" ? body.blobberDisplayName : "",
      sourceUrl: typeof body.sourceUrl === "string" ? body.sourceUrl : "",
      userId: user.id,
      userDisplayName: user.displayName,
      username: user.username,
    });
    if ("error" in attribution) {
      return NextResponse.json({ error: attribution.error }, { status: 400 });
    }
    blobberId = attribution.blobberId;
    sourceUrl = attribution.sourceUrl;
  }

  const requeueReview =
    sticker.moderationStatus === MODERATION_STATUS.needsEdit ||
    sticker.moderationStatus === MODERATION_STATUS.approved;
  const nextTitle = title ?? sticker.title;

  await prisma.$transaction(async (tx) => {
    await tx.sticker.update({
      where: { id: sticker.id },
      data: {
        ...(title !== null ? { title } : {}),
        ...(description !== undefined ? { description } : {}),
        ...(visibility !== undefined ? { visibility } : {}),
        ...(categoryId !== undefined ? { categoryId } : {}),
        ...(blobberId !== undefined ? { blobberId, sourceUrl } : {}),
        ...(requeueReview
          ? {
              moderationStatus: MODERATION_STATUS.pendingReview,
              moderationNote: null,
              searchMetaStatus: SEARCH_META_STATUS.stale,
            }
          : {}),
      },
    });

    if (tagNames !== undefined) {
      await tx.stickerTag.deleteMany({ where: { stickerId: sticker.id } });
      for (const name of tagNames) {
        const display = normalizeTagName(name);
        const tSlug = tagSlug(display);
        if (!tSlug || !display) continue;
        const tag = await tx.tag.upsert({
          where: { slug: tSlug },
          create: { slug: tSlug, name: display },
          update: { name: display },
        });
        await tx.stickerTag.create({
          data: { stickerId: sticker.id, tagId: tag.id },
        });
      }
    }
  });

  await recordModerationEvent({
    subjectType: MODERATION_SUBJECT.sticker,
    subjectId: sticker.id,
    subjectTitle: nextTitle,
    action: requeueReview
      ? MODERATION_ACTION.resubmitted
      : MODERATION_ACTION.edited,
    actorId: user.id,
  });
  syncStickerSearch(sticker.id);

  return NextResponse.json({
    ok: true,
    status: requeueReview ? MODERATION_STATUS.pendingReview : sticker.moderationStatus,
  });
}

/** Superadmin: hard-delete sticker from library (DB, Glass derivatives, Meili). */
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const user = await sessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (
    !canManageAdmins({ role: user.role, accountStatus: user.accountStatus })
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const sticker = await findByIdOrSlug(id, (where) =>
    prisma.sticker.findUnique({ where, select: { id: true, title: true } }),
  );
  if (!sticker) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  await recordModerationEvent({
    subjectType: MODERATION_SUBJECT.sticker,
    subjectId: sticker.id,
    subjectTitle: sticker.title,
    action: MODERATION_ACTION.deleted,
    actorId: user.id,
  });

  try {
    await purgeSticker(sticker.id, { detachSheets: true });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Superadmin sticker purge failed:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Delete failed" },
      { status: 502 },
    );
  }
}
