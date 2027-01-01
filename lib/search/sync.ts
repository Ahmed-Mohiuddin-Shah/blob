import { ensureMeiliIndexes } from "@/lib/meili/bootstrap";
import { getMeili, isMeiliConfigured } from "@/lib/meili/client";
import { MEILI_INDEX } from "@/lib/meili/indexes";
import { logMeiliError } from "@/lib/processing-log";
import {
  buildBlobberSearchDoc,
  buildClipSearchDoc,
  buildCollectionSearchDoc,
  buildPostSearchDoc,
  buildPosterSearchDoc,
  buildPrintSearchDoc,
  buildStickerSearchDoc,
  clipSearchDocId,
  printSearchDocId,
} from "@/lib/search/documents";
import { COLLECTION_ITEM } from "@/lib/collections";
import { prisma } from "@/lib/prisma";
import { updateSearchMeta } from "@/lib/search/meta-store";
import type { EnrichSubject } from "@/lib/search/prompt-defaults";

async function ready(): Promise<ReturnType<typeof getMeili>> {
  if (!isMeiliConfigured()) return null;
  await ensureMeiliIndexes();
  return getMeili();
}

export async function upsertStickerSearch(
  stickerId: bigint,
): Promise<void> {
  const meili = await ready();
  if (!meili) return;
  const doc = await buildStickerSearchDoc(stickerId);
  if (!doc) {
    await meili.index(MEILI_INDEX.stickers).deleteDocument(stickerId.toString()).catch(() => {});
    return;
  }
  await meili.index(MEILI_INDEX.stickers).addDocuments([doc]);
  await prisma.sticker.update({
    where: { id: stickerId },
    data: { searchIndexedAt: new Date() },
  });
}

export async function deleteStickerSearch(stickerId: bigint): Promise<void> {
  const meili = await ready();
  if (!meili) return;
  await meili.index(MEILI_INDEX.stickers).deleteDocument(stickerId.toString()).catch(() => {});
}

export async function patchStickerPopularity(
  stickerId: bigint,
  attrs: {
    likesCount: number;
    collectionMembershipCount: number;
    printMembershipCount: number;
    popularityScore: number;
  },
): Promise<void> {
  const meili = await ready();
  if (!meili) return;
  const row = await prisma.sticker.findUnique({
    where: { id: stickerId },
    select: { searchIndexedAt: true },
  });
  if (!row?.searchIndexedAt) return;
  await meili.index(MEILI_INDEX.stickers).updateDocuments([
    { id: stickerId.toString(), ...attrs },
  ]);
}

export async function upsertCollectionSearch(collectionId: bigint): Promise<void> {
  const meili = await ready();
  if (!meili) return;
  const doc = await buildCollectionSearchDoc(collectionId);
  if (!doc) return;
  await meili.index(MEILI_INDEX.collections).addDocuments([doc]);
}

export async function upsertPrintSearch(
  kind: "sheet" | "pack",
  id: bigint,
): Promise<void> {
  const meili = await ready();
  if (!meili) return;
  const doc = await buildPrintSearchDoc(kind, id);
  if (!doc) {
    await meili
      .index(MEILI_INDEX.prints)
      .deleteDocument(printSearchDocId(kind, id))
      .catch(() => {});
    // Drop legacy colon ids from earlier bootstrap.
    await meili
      .index(MEILI_INDEX.prints)
      .deleteDocument(`${kind}:${id}`)
      .catch(() => {});
    return;
  }
  await meili.index(MEILI_INDEX.prints).addDocuments([doc]);
}

export async function upsertBlobberSearch(blobberId: bigint): Promise<void> {
  const meili = await ready();
  if (!meili) return;
  const doc = await buildBlobberSearchDoc(blobberId);
  if (!doc) return;
  await meili.index(MEILI_INDEX.blobbers).addDocuments([doc]);
}

export async function deletePosterSearch(posterId: bigint): Promise<void> {
  const meili = await ready();
  if (!meili) return;
  await meili
    .index(MEILI_INDEX.posters)
    .deleteDocument(posterId.toString())
    .catch(() => {});
}

export async function deleteClipSearch(docId: string): Promise<void> {
  const meili = await ready();
  if (!meili) return;
  await meili.index(MEILI_INDEX.clips).deleteDocument(docId).catch(() => {});
}

export async function upsertPosterSearch(posterId: bigint): Promise<void> {
  const meili = await ready();
  if (!meili) return;
  const doc = await buildPosterSearchDoc(posterId);
  if (!doc) {
    await meili
      .index(MEILI_INDEX.posters)
      .deleteDocument(posterId.toString())
      .catch(() => {});
    return;
  }
  await meili.index(MEILI_INDEX.posters).addDocuments([doc]);
  await updateSearchMeta("poster", posterId, { searchIndexedAt: new Date() });
}

export async function upsertClipSearch(clipId: bigint): Promise<void> {
  const meili = await ready();
  if (!meili) return;
  const doc = await buildClipSearchDoc(clipId);
  if (!doc) {
    await meili
      .index(MEILI_INDEX.clips)
      .deleteDocument(clipSearchDocId("clip", clipId))
      .catch(() => {});
    return;
  }
  await meili.index(MEILI_INDEX.clips).addDocuments([doc]);
  await updateSearchMeta("clip", clipId, { searchIndexedAt: new Date() });
}

export async function upsertPostSearch(postId: bigint): Promise<void> {
  const meili = await ready();
  if (!meili) return;
  const doc = await buildPostSearchDoc(postId);
  if (!doc) {
    await meili
      .index(MEILI_INDEX.clips)
      .deleteDocument(clipSearchDocId("post", postId))
      .catch(() => {});
    return;
  }
  await meili.index(MEILI_INDEX.clips).addDocuments([doc]);
  await updateSearchMeta("post", postId, { searchIndexedAt: new Date() });
}

const UPSERT: Record<EnrichSubject, (id: bigint) => Promise<void>> = {
  sticker: upsertStickerSearch,
  poster: upsertPosterSearch,
  clip: upsertClipSearch,
  post: upsertPostSearch,
};

export function upsertSubjectSearch(
  subject: EnrichSubject,
  id: bigint,
): Promise<void> {
  return UPSERT[subject](id);
}

/** Collections, sheets and packs carry their members' text; refresh them too. */
export async function syncContainersOf(
  subject: EnrichSubject,
  id: bigint,
): Promise<void> {
  if (!isMeiliConfigured()) return;
  const refs: { subjectType: string; subjectId: bigint | { in: bigint[] } }[] = [
    { subjectType: COLLECTION_ITEM[subject], subjectId: id },
  ];
  if (subject === "post") {
    const slides = await prisma.postSlide.findMany({
      where: { postId: id },
      select: { id: true },
    });
    refs.push({
      subjectType: COLLECTION_ITEM.postSlide,
      subjectId: { in: slides.map((s) => s.id) },
    });
  }
  const collections = await prisma.collectionItem.findMany({
    where: { OR: refs },
    distinct: ["collectionId"],
    select: { collectionId: true },
  });
  for (const c of collections) await upsertCollectionSearch(c.collectionId);

  if (subject !== "sticker") return;
  const containsSticker = { stickers: { some: { stickerId: id } } };
  const [sheets, packs] = await Promise.all([
    prisma.stickerSheet.findMany({
      where: containsSticker,
      select: { id: true },
    }),
    prisma.stickerPack.findMany({
      where: { sheets: { some: { sheet: containsSticker } } },
      select: { id: true },
    }),
  ]);
  for (const s of sheets) await upsertPrintSearch("sheet", s.id);
  for (const p of packs) await upsertPrintSearch("pack", p.id);
}

/** Fire and forget: reindex an item and whatever contains it. */
function syncSubject(subject: EnrichSubject, id: bigint): void {
  void upsertSubjectSearch(subject, id)
    .then(() => syncContainersOf(subject, id))
    .catch((err) => {
      console.error("sync search", subject, id.toString(), err);
      logMeiliError(`upsert ${subject} ${id}`, err);
    });
}

export function syncPosterSearch(posterId: bigint): void {
  syncSubject("poster", posterId);
}

export function syncClipSearch(clipId: bigint): void {
  syncSubject("clip", clipId);
}

export function syncPostSearch(postId: bigint): void {
  syncSubject("post", postId);
}

export function syncStickerSearch(stickerId: bigint): void {
  syncSubject("sticker", stickerId);
}

export function syncCollectionSearch(collectionId: bigint): void {
  void upsertCollectionSearch(collectionId).catch((err) => {
    console.error("upsertCollectionSearch", collectionId.toString(), err);
    logMeiliError(`upsert collection ${collectionId}`, err);
  });
}

export function syncPrintSearch(kind: "sheet" | "pack", id: bigint): void {
  void upsertPrintSearch(kind, id).catch((err) => {
    console.error("upsertPrintSearch", kind, id.toString(), err);
    logMeiliError(`upsert print ${kind}:${id}`, err);
  });
}
