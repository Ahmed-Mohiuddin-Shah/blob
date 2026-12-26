import { NextResponse } from "next/server";
import { listBrowseClipsAndPosts } from "@/lib/library-browse";
import { assertClipUpload, storeLibraryAsset } from "@/lib/library-assets";
import {
  parseLibraryCreateForm,
  uniqueLibrarySlug,
  upsertLibraryTags,
} from "@/lib/library-meta";
import { enqueueClipEncode } from "@/lib/library-process";
import { requireMember } from "@/lib/library-http";
import {
  MODERATION_ACTION,
  MODERATION_STATUS,
  MODERATION_SUBJECT,
  recordModerationEvent,
} from "@/lib/moderation";
import { prisma } from "@/lib/prisma";
import { sessionUser } from "@/lib/session-user";
import { PROCESSING_STATUS } from "@/lib/stickers";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const user = await sessionUser();
  const mine = url.searchParams.get("mine") === "1";
  if (mine && !user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }
  const result = await listBrowseClipsAndPosts({
    q: url.searchParams.get("q") ?? "",
    kind: url.searchParams.get("kind") ?? "all",
    cursor: url.searchParams.get("cursor"),
    mine,
    status: url.searchParams.get("status"),
    user: user
      ? { id: user.id, role: user.role, accountStatus: user.accountStatus }
      : null,
  });
  return NextResponse.json(result);
}

export async function POST(request: Request) {
  const gate = await requireMember();
  if ("error" in gate) return gate.error;
  const user = gate.user;

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Expected multipart form" }, { status: 400 });
  }
  const meta = await parseLibraryCreateForm(form, user);
  if ("error" in meta) {
    return NextResponse.json({ error: meta.error }, { status: 400 });
  }
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "file required" }, { status: 400 });
  }
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const detected = assertClipUpload(bytes, file.type || "video/mp4");
    const asset = await storeLibraryAsset({
      userId: user.id,
      glassPrivatePrismId: user.glassPrivatePrismId,
      bytes,
      mimeType: detected.mime,
      fileExtension: detected.ext,
      title: file.name || "clip",
    });
    const slug = await uniqueLibrarySlug(meta.title, async (s) =>
      !!(await prisma.clip.findUnique({ where: { slug: s } })),
    );
    const clip = await prisma.clip.create({
      data: {
        title: meta.title,
        description: meta.description,
        slug,
        createdById: user.id,
        uploadedById: user.id,
        categoryId: meta.categoryId,
        blobberId: meta.blobberId,
        sourceUrl: meta.sourceUrl,
        visibility: meta.visibility,
        moderationStatus: MODERATION_STATUS.pendingReview,
        processingStatus: PROCESSING_STATUS.processing,
        originalAssetId: asset.id,
      },
    });
    await upsertLibraryTags("clip", clip.id, meta.tagNames);
    await recordModerationEvent({
      subjectType: MODERATION_SUBJECT.clip,
      subjectId: clip.id,
      subjectTitle: clip.title,
      action: MODERATION_ACTION.submitted,
      actorId: user.id,
    });
    enqueueClipEncode(clip.id);
    return NextResponse.json({
      ok: true,
      id: clip.id.toString(),
      slug: clip.slug,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Create failed";
    const status = /must be|too large/i.test(message) ? 400 : 502;
    return NextResponse.json({ error: message }, { status });
  }
}
