import { NextResponse } from "next/server";
import { ingestSlideFile, storeLibraryAsset } from "@/lib/library-assets";
import { MAX_POST_SLIDES, MIN_POST_SLIDES } from "@/lib/library";
import {
  parseLibraryCreateForm,
  uniqueLibrarySlug,
  upsertLibraryTags,
} from "@/lib/library-meta";
import { enqueuePostThumbs } from "@/lib/library-process";
import { requireMember } from "@/lib/library-http";
import {
  MODERATION_ACTION,
  MODERATION_STATUS,
  MODERATION_SUBJECT,
  recordModerationEvent,
} from "@/lib/moderation";
import { prisma } from "@/lib/prisma";
import { PROCESSING_STATUS } from "@/lib/stickers";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const { listBrowseClipsAndPosts } = await import("@/lib/library-browse");
  const { sessionUser } = await import("@/lib/session-user");
  const user = await sessionUser();
  const mine = url.searchParams.get("mine") === "1";
  if (mine && !user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }
  const result = await listBrowseClipsAndPosts({
    q: url.searchParams.get("q") ?? "",
    kind: "posts",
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

  const files = form.getAll("slides").filter((f): f is File => f instanceof File);
  if (files.length < MIN_POST_SLIDES || files.length > MAX_POST_SLIDES) {
    return NextResponse.json(
      { error: `Posts need ${MIN_POST_SLIDES}–${MAX_POST_SLIDES} slides` },
      { status: 400 },
    );
  }

  try {
    const slides: {
      assetId: bigint;
      mimeType: string;
      width: number;
      height: number;
      sizeBytes: number;
    }[] = [];
    for (const file of files) {
      const ingested = await ingestSlideFile(
        new Uint8Array(await file.arrayBuffer()),
        file.type || "application/octet-stream",
      );
      const asset = await storeLibraryAsset({
        userId: user.id,
        glassPrivatePrismId: user.glassPrivatePrismId,
        bytes: ingested.bytes,
        mimeType: ingested.mimeType,
        fileExtension: ingested.fileExtension,
        title: file.name || "slide",
        width: ingested.width,
        height: ingested.height,
      });
      slides.push({
        assetId: asset.id,
        mimeType: ingested.mimeType,
        width: ingested.width,
        height: ingested.height,
        sizeBytes: ingested.bytes.byteLength,
      });
    }

    const slug = await uniqueLibrarySlug(meta.title, async (s) =>
      !!(await prisma.post.findUnique({ where: { slug: s } })),
    );
    const post = await prisma.post.create({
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
        slides: {
          create: slides.map((s, i) => ({
            sortOrder: i,
            originalAssetId: s.assetId,
            mimeType: s.mimeType,
            width: s.width,
            height: s.height,
            sizeBytes: BigInt(s.sizeBytes),
          })),
        },
      },
    });
    await upsertLibraryTags("post", post.id, meta.tagNames);
    await recordModerationEvent({
      subjectType: MODERATION_SUBJECT.post,
      subjectId: post.id,
      subjectTitle: post.title,
      action: MODERATION_ACTION.submitted,
      actorId: user.id,
    });
    enqueuePostThumbs(post.id);
    return NextResponse.json({
      ok: true,
      id: post.id.toString(),
      slug: post.slug,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Create failed";
    const status = /must be|too large|long edge|Slides/i.test(message)
      ? 400
      : 502;
    return NextResponse.json({ error: message }, { status });
  }
}
