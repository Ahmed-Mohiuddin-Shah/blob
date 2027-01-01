import { NextResponse } from "next/server";
import { canModerate } from "@/lib/capabilities";
import { parseBlobberAttributionInput, blobberPublicHref } from "@/lib/blobbers";
import { parseTagNames, parseVisibility } from "@/lib/composition";
import { FAVORITE_SUBJECT } from "@/lib/favorites";
import { findByIdOrSlug } from "@/lib/id-or-slug";
import {
  canAccessLibraryItem,
  canOwnerEditLibrary,
  isLibraryEditor,
  libraryCategoryJson,
} from "@/lib/library";
import { upsertLibraryTags } from "@/lib/library-meta";
import {
  MODERATION_ACTION,
  MODERATION_STATUS,
  MODERATION_SUBJECT,
  recordModerationEvent,
} from "@/lib/moderation";
import { syncPostSearch } from "@/lib/search/sync";
import { prisma } from "@/lib/prisma";
import { sessionUser } from "@/lib/session-user";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const user = await sessionUser();
  const isAdmin = !!(
    user && canModerate({ role: user.role, accountStatus: user.accountStatus })
  );
  const post = await findByIdOrSlug(id, (where) =>
    prisma.post.findUnique({
      where,
      include: {
        blobber: { select: { id: true, displayName: true, slug: true, userId: true } },
        category: { select: { id: true, name: true, slug: true } },
        tags: { include: { tag: { select: { name: true, slug: true } } } },
        slides: { orderBy: { sortOrder: "asc" } },
      },
    }),
  );
  if (!post) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (
    !canAccessLibraryItem(
      { ...post, blobberUserId: post.blobber?.userId ?? null },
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
            subjectType: FAVORITE_SUBJECT.post,
            subjectId: post.id,
          },
        },
      })
    : null;
  return NextResponse.json({
    id: post.id.toString(),
    title: post.title,
    slug: post.slug,
    description: post.description,
    visibility: post.visibility,
    moderationStatus: post.moderationStatus,
    processingStatus: post.processingStatus,
    likesCount: String(post.likesCount),
    favourited: !!favourite,
    sourceUrl: post.sourceUrl,
    blobber: post.blobber
      ? {
          id: post.blobber.id.toString(),
          displayName: post.blobber.displayName,
          href: blobberPublicHref(post.blobber),
        }
      : null,
    category: libraryCategoryJson(post.category),
    tags: post.tags.map((t) => t.tag),
    slides: post.slides.map((s) => ({
      id: s.id.toString(),
      sortOrder: s.sortOrder,
      width: s.width,
      height: s.height,
      mimeType: s.mimeType,
      thumbnail: `/api/posts/${post.id}/slides/${s.id}/media/thumbnail`,
      original: `/api/posts/${post.id}/slides/${s.id}/media/original`,
    })),
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await sessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;
  const post = await findByIdOrSlug(id, (where) =>
    prisma.post.findUnique({
      where,
      include: { blobber: { select: { userId: true } } },
    }),
  );
  if (!post) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const isAdmin = canModerate({ role: user.role, accountStatus: user.accountStatus });
  if (!isLibraryEditor(post, user.id, post.blobber?.userId ?? null) && !isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!canOwnerEditLibrary(post.moderationStatus)) {
    return NextResponse.json(
      { error: "Post is awaiting review and cannot be edited" },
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
  if (typeof body.description === "string") data.description = body.description.trim() || null;
  if (typeof body.visibility === "string") data.visibility = parseVisibility(body.visibility);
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
  if (post.moderationStatus === MODERATION_STATUS.needsEdit) {
    data.moderationStatus = MODERATION_STATUS.pendingReview;
    data.moderationNote = null;
  }
  await prisma.post.update({ where: { id: post.id }, data });
  if (typeof body.tags === "string") {
    await upsertLibraryTags("post", post.id, parseTagNames(body.tags));
  }
  await recordModerationEvent({
    subjectType: MODERATION_SUBJECT.post,
    subjectId: post.id,
    subjectTitle: post.title,
    action:
      post.moderationStatus === MODERATION_STATUS.needsEdit
        ? MODERATION_ACTION.resubmitted
        : MODERATION_ACTION.edited,
    actorId: user.id,
  });
  syncPostSearch(post.id);
  return NextResponse.json({ ok: true });
}
