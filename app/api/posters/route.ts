import { NextResponse } from "next/server";
import { ingestPosterFile, storeLibraryAsset } from "@/lib/library-assets";
import { listBrowsePosters } from "@/lib/library-browse";
import { parseLibraryCreateForm, uniqueLibrarySlug, upsertLibraryTags } from "@/lib/library-meta";
import { enqueuePosterProcess } from "@/lib/library-process";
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
  const result = await listBrowsePosters({
    q: url.searchParams.get("q") ?? "",
    ratio: url.searchParams.get("ratio") ?? "",
    category: url.searchParams.get("category") ?? "",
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
    const ingested = await ingestPosterFile(
      new Uint8Array(await file.arrayBuffer()),
      file.type || "application/octet-stream",
    );
    const asset = await storeLibraryAsset({
      userId: user.id,
      glassPrivatePrismId: user.glassPrivatePrismId,
      bytes: ingested.bytes,
      mimeType: ingested.mimeType,
      fileExtension: ingested.fileExtension,
      title: file.name || "poster",
      width: ingested.width,
      height: ingested.height,
    });
    const slug = await uniqueLibrarySlug(meta.title, async (s) =>
      !!(await prisma.poster.findUnique({ where: { slug: s } })),
    );
    const poster = await prisma.poster.create({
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
        sourceFormat: ingested.sourceFormat,
        width: ingested.width,
        height: ingested.height,
        ratioBucket: ingested.ratioBucket,
      },
    });
    await upsertLibraryTags("poster", poster.id, meta.tagNames);
    await recordModerationEvent({
      subjectType: MODERATION_SUBJECT.poster,
      subjectId: poster.id,
      subjectTitle: poster.title,
      action: MODERATION_ACTION.submitted,
      actorId: user.id,
    });
    enqueuePosterProcess(poster.id);
    return NextResponse.json({
      ok: true,
      id: poster.id.toString(),
      slug: poster.slug,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Create failed";
    const status =
      /too large|must be|rejected|Not an SVG|long edge|empty/i.test(message)
        ? 400
        : 502;
    return NextResponse.json({ error: message }, { status });
  }
}
