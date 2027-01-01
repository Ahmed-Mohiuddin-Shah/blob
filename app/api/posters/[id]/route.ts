import { NextResponse } from "next/server";
import { blobberPublicHref } from "@/lib/blobbers";
import { FAVORITE_SUBJECT } from "@/lib/favorites";
import { findByIdOrSlug } from "@/lib/id-or-slug";
import {
  canAccessLibraryItem,
  canOwnerEditLibrary,
  isLibraryEditor,
  libraryCategoryJson,
} from "@/lib/library";
import { parseTagNames, parseVisibility } from "@/lib/composition";
import { parseBlobberAttributionInput } from "@/lib/blobbers";
import { upsertLibraryTags } from "@/lib/library-meta";
import { purgePoster } from "@/lib/library-purge";
import {
  MODERATION_ACTION,
  MODERATION_STATUS,
  MODERATION_SUBJECT,
  recordModerationEvent,
} from "@/lib/moderation";
import { syncPosterSearch } from "@/lib/search/sync";
import { prisma } from "@/lib/prisma";
import { sessionUser } from "@/lib/session-user";
import { canModerate } from "@/lib/capabilities";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const user = await sessionUser();
  const isAdmin = !!(
    user && canModerate({ role: user.role, accountStatus: user.accountStatus })
  );
  const poster = await findByIdOrSlug(id, (where) =>
    prisma.poster.findUnique({
      where,
      include: {
        blobber: { select: { id: true, displayName: true, slug: true, userId: true } },
        category: { select: { id: true, name: true, slug: true } },
        tags: { include: { tag: { select: { name: true, slug: true } } } },
      },
    }),
  );
  if (!poster) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (
    !canAccessLibraryItem(
      { ...poster, blobberUserId: poster.blobber?.userId ?? null },
      { viewerId: user?.id ?? null, isAdmin },
    )
  ) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const favourite = user
    ? await prisma.favorite.findUnique({
        where: {
          userId_subjectType_subjectId: {
            userId: user.id,
            subjectType: FAVORITE_SUBJECT.poster,
            subjectId: poster.id,
          },
        },
      })
    : null;
  return NextResponse.json({
    id: poster.id.toString(),
    title: poster.title,
    slug: poster.slug,
    description: poster.description,
    visibility: poster.visibility,
    moderationStatus: poster.moderationStatus,
    processingStatus: poster.processingStatus,
    sourceFormat: poster.sourceFormat,
    ratioBucket: poster.ratioBucket,
    width: poster.width,
    height: poster.height,
    likesCount: String(poster.likesCount),
    favourited: !!favourite,
    sourceUrl: poster.sourceUrl,
    blobber: poster.blobber
      ? {
          id: poster.blobber.id.toString(),
          displayName: poster.blobber.displayName,
          href: blobberPublicHref(poster.blobber),
        }
      : null,
    category: libraryCategoryJson(poster.category),
    tags: poster.tags.map((t) => t.tag),
    media: {
      thumbnail: `/api/posters/${poster.id}/media/thumbnail`,
      display: `/api/posters/${poster.id}/media/display`,
      original: `/api/posters/${poster.id}/media/original`,
    },
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await sessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;
  const poster = await findByIdOrSlug(id, (where) =>
    prisma.poster.findUnique({
      where,
      include: { blobber: { select: { userId: true } } },
    }),
  );
  if (!poster) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const isAdmin = canModerate({ role: user.role, accountStatus: user.accountStatus });
  if (
    !isLibraryEditor(poster, user.id, poster.blobber?.userId ?? null) &&
    !isAdmin
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!canOwnerEditLibrary(poster.moderationStatus)) {
    return NextResponse.json(
      { error: "Poster is awaiting review and cannot be edited" },
      { status: 409 },
    );
  }
  const body = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  if (!body) return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });

  const data: Record<string, unknown> = {};
  if (typeof body.title === "string") {
    const title = body.title.trim().slice(0, 200);
    if (!title) return NextResponse.json({ error: "Title required" }, { status: 400 });
    data.title = title;
  }
  if (typeof body.description === "string") {
    data.description = body.description.trim() || null;
  }
  if (typeof body.visibility === "string") {
    data.visibility = parseVisibility(body.visibility);
  }
  if ("categoryId" in body) {
    data.categoryId =
      body.categoryId == null || body.categoryId === ""
        ? null
        : BigInt(String(body.categoryId));
  }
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
    data.blobberId = attribution.blobberId;
    data.sourceUrl = attribution.sourceUrl;
  }
  if (poster.moderationStatus === MODERATION_STATUS.needsEdit) {
    data.moderationStatus = MODERATION_STATUS.pendingReview;
    data.moderationNote = null;
  }
  await prisma.poster.update({ where: { id: poster.id }, data });
  if (typeof body.tags === "string") {
    await upsertLibraryTags("poster", poster.id, parseTagNames(body.tags));
  }
  await recordModerationEvent({
    subjectType: MODERATION_SUBJECT.poster,
    subjectId: poster.id,
    subjectTitle: poster.title,
    action:
      poster.moderationStatus === MODERATION_STATUS.needsEdit
        ? MODERATION_ACTION.resubmitted
        : MODERATION_ACTION.edited,
    actorId: user.id,
  });
  syncPosterSearch(poster.id);
  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  void _request;
  return NextResponse.json({ error: "Not found" }, { status: 404 });
}

void purgePoster;
