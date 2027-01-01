import { NextResponse } from "next/server";
import { approveLibraryItem, linkGlassPublic, requireAdmin } from "@/lib/library-http";
import { enqueueClipEncode, enqueuePosterProcess, enqueuePostThumbs } from "@/lib/library-process";
import { purgeClip, purgePoster, purgePost } from "@/lib/library-purge";
import {
  MODERATION_ACTION,
  MODERATION_STATUS,
  MODERATION_SUBJECT,
  recordModerationEvent,
} from "@/lib/moderation";
import { findByIdOrSlug } from "@/lib/id-or-slug";
import { prisma } from "@/lib/prisma";
import { PROCESSING_STATUS } from "@/lib/stickers";
import { needsEnrichOnApprove, queueEnrich } from "@/lib/search/meta-review";
import { syncClipSearch, syncPosterSearch, syncPostSearch } from "@/lib/search/sync";

type Kind = "poster" | "clip" | "post";

async function load(kind: Kind, id: string) {
  if (kind === "poster") {
    return findByIdOrSlug(id, (where) => prisma.poster.findUnique({ where }));
  }
  if (kind === "clip") {
    return findByIdOrSlug(id, (where) => prisma.clip.findUnique({ where }));
  }
  return findByIdOrSlug(id, (where) =>
    prisma.post.findUnique({
      where,
      include: { slides: true },
    }),
  );
}

export async function libraryApprove(kind: Kind, id: string) {
  const gate = await requireAdmin();
  if ("error" in gate) return gate.error;
  const row = await load(kind, id);
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const wasApproved = row.moderationStatus === MODERATION_STATUS.approved;
  const res = await approveLibraryItem({
    subjectType: kind,
    id: row.id,
    title: row.title,
    processingStatus: row.processingStatus,
    moderationStatus: row.moderationStatus,
    visibility: row.visibility,
    publishedAt: row.publishedAt,
    adminId: gate.user.id,
    linkPublic: async () => {
      if (kind === "poster") {
        const p = row as typeof row & {
          thumbnailGlassObjectId: string | null;
          thumbnailGlassPrismId: string | null;
          displayGlassObjectId: string | null;
          displayGlassPrismId: string | null;
          originalAssetId: bigint;
        };
        const asset = await prisma.asset.findUnique({
          where: { id: p.originalAssetId },
        });
        const updates: Record<string, string> = {};
        if (p.thumbnailGlassObjectId && p.thumbnailGlassPrismId) {
          updates.thumbnailGlassPrismId = await linkGlassPublic(
            p.thumbnailGlassObjectId,
            p.thumbnailGlassPrismId,
          );
        }
        if (p.displayGlassObjectId && p.displayGlassPrismId) {
          updates.displayGlassPrismId = await linkGlassPublic(
            p.displayGlassObjectId,
            p.displayGlassPrismId,
          );
        }
        if (asset) {
          const prism = await linkGlassPublic(asset.glassObjectId, asset.glassPrismId);
          await prisma.asset.update({
            where: { id: asset.id },
            data: { glassPrismId: prism },
          });
        }
        if (Object.keys(updates).length) {
          await prisma.poster.update({ where: { id: p.id }, data: updates });
        }
      } else if (kind === "clip") {
        const c = row as typeof row & {
          playbackGlassObjectId: string | null;
          playbackGlassPrismId: string | null;
          thumbnailGlassObjectId: string | null;
          thumbnailGlassPrismId: string | null;
        };
        const updates: Record<string, string> = {};
        if (c.playbackGlassObjectId && c.playbackGlassPrismId) {
          updates.playbackGlassPrismId = await linkGlassPublic(
            c.playbackGlassObjectId,
            c.playbackGlassPrismId,
          );
        }
        if (c.thumbnailGlassObjectId && c.thumbnailGlassPrismId) {
          updates.thumbnailGlassPrismId = await linkGlassPublic(
            c.thumbnailGlassObjectId,
            c.thumbnailGlassPrismId,
          );
        }
        if (Object.keys(updates).length) {
          await prisma.clip.update({ where: { id: c.id }, data: updates });
        }
      } else {
        const post = row as typeof row & {
          slides: {
            id: bigint;
            originalAssetId: bigint;
            thumbnailGlassObjectId: string | null;
            thumbnailGlassPrismId: string | null;
          }[];
        };
        for (const slide of post.slides) {
          if (slide.thumbnailGlassObjectId && slide.thumbnailGlassPrismId) {
            const prism = await linkGlassPublic(
              slide.thumbnailGlassObjectId,
              slide.thumbnailGlassPrismId,
            );
            await prisma.postSlide.update({
              where: { id: slide.id },
              data: { thumbnailGlassPrismId: prism },
            });
          }
          const asset = await prisma.asset.findUnique({
            where: { id: slide.originalAssetId },
          });
          if (asset) {
            const prism = await linkGlassPublic(
              asset.glassObjectId,
              asset.glassPrismId,
            );
            await prisma.asset.update({
              where: { id: asset.id },
              data: { glassPrismId: prism },
            });
          }
        }
      }
    },
    markApproved: async () => {
      const data = {
        moderationStatus: MODERATION_STATUS.approved,
        moderationNote: null,
        publishedAt: row.publishedAt ?? new Date(),
      };
      if (kind === "poster") await prisma.poster.update({ where: { id: row.id }, data });
      else if (kind === "clip") await prisma.clip.update({ where: { id: row.id }, data });
      else await prisma.post.update({ where: { id: row.id }, data });
    },
    syncSearch: () => {
      if (kind === "poster") syncPosterSearch(row.id);
      else if (kind === "clip") syncClipSearch(row.id);
      else syncPostSearch(row.id);
    },
  });
  if (res.ok && !wasApproved && needsEnrichOnApprove(row.searchMetaStatus)) {
    await queueEnrich(kind, row.id);
  }
  return res;
}

export async function libraryReject(kind: Kind, id: string) {
  const gate = await requireAdmin();
  if ("error" in gate) return gate.error;
  const row = await load(kind, id);
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await recordModerationEvent({
    subjectType: kind,
    subjectId: row.id,
    subjectTitle: row.title,
    action: MODERATION_ACTION.rejected,
    actorId: gate.user.id,
  });
  if (kind === "poster") await purgePoster(row.id);
  else if (kind === "clip") await purgeClip(row.id);
  else await purgePost(row.id);
  return NextResponse.json({ ok: true, status: MODERATION_STATUS.rejected });
}

export async function libraryRequestEdit(kind: Kind, id: string, request: Request) {
  const gate = await requireAdmin();
  if ("error" in gate) return gate.error;
  const body = (await request.json().catch(() => null)) as { note?: string } | null;
  const note = (body?.note ?? "").trim();
  if (!note) {
    return NextResponse.json({ error: "Note is required" }, { status: 400 });
  }
  const row = await load(kind, id);
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const data = {
    moderationStatus: MODERATION_STATUS.needsEdit,
    moderationNote: note.slice(0, 2000),
  };
  if (kind === "poster") await prisma.poster.update({ where: { id: row.id }, data });
  else if (kind === "clip") await prisma.clip.update({ where: { id: row.id }, data });
  else await prisma.post.update({ where: { id: row.id }, data });
  await recordModerationEvent({
    subjectType: kind,
    subjectId: row.id,
    subjectTitle: row.title,
    action: MODERATION_ACTION.editRequested,
    actorId: gate.user.id,
    note,
  });
  return NextResponse.json({ ok: true, status: MODERATION_STATUS.needsEdit });
}

export async function libraryReprocess(kind: Kind, id: string) {
  const gate = await requireAdmin();
  if ("error" in gate) return gate.error;
  const row = await load(kind, id);
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const data = {
    processingStatus: PROCESSING_STATUS.processing,
    processingError: null,
  };
  if (kind === "poster") {
    await prisma.poster.update({ where: { id: row.id }, data });
    enqueuePosterProcess(row.id);
  } else if (kind === "clip") {
    await prisma.clip.update({ where: { id: row.id }, data });
    enqueueClipEncode(row.id);
  } else {
    await prisma.post.update({ where: { id: row.id }, data });
    enqueuePostThumbs(row.id);
  }
  return NextResponse.json({ ok: true });
}

void MODERATION_SUBJECT;
