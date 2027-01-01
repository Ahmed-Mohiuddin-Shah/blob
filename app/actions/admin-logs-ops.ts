"use server";

import { headers } from "next/headers";
import { getSession } from "@/lib/auth";
import { canManageAdmins } from "@/lib/capabilities";
import { enqueueCompositionEncode } from "@/lib/composition-encode";
import { enqueueJob } from "@/lib/jobs/enqueue";
import {
  CATALOG_REINDEX_SUBJECT_ID,
  JOB_TYPE,
} from "@/lib/jobs/types";
import { isMeiliConfigured } from "@/lib/meili/client";
import { prisma } from "@/lib/prisma";
import { SEARCH_META_STATUS } from "@/lib/search/constants";
import { MODERATION_STATUS } from "@/lib/moderation";
import { queueEnrich } from "@/lib/search/meta-review";
import {
  countSearchMeta,
  ENRICH_SUBJECTS,
  listSearchMeta,
  type SearchMetaWhere,
} from "@/lib/search/meta-store";
import type { EnrichSubject } from "@/lib/search/prompt-defaults";
import type { ReindexResult } from "@/lib/search/reindex";
import {
  MEDIA_ASSET_STATUS,
  MEDIA_KIND,
  PROCESSING_STATUS,
} from "@/lib/stickers";

export type LogsOpState = {
  ok?: boolean;
  error?: string;
  queued?: number;
  result?: ReindexResult;
};

async function requireSuperadminUser() {
  const reqHeaders = await headers();
  const session = await getSession(
    new Request("http://localhost", { headers: reqHeaders }),
  );
  if (!session?.user?.id) return null;
  const user = await prisma.user.findUnique({
    where: { id: BigInt(session.user.id) },
  });
  if (
    !user ||
    !canManageAdmins({ role: user.role, accountStatus: user.accountStatus })
  ) {
    return null;
  }
  return user;
}

/** Stickers with full image but no ready og (includes failed “no free slots”). */
function missingOgWhere() {
  return {
    // Skip in-flight encodes; include failed leftovers from concurrency races.
    processingStatus: {
      in: [PROCESSING_STATUS.ready, PROCESSING_STATUS.failed],
    },
    media: {
      some: {
        kind: MEDIA_KIND.image,
        status: MEDIA_ASSET_STATUS.ready,
      },
      none: {
        kind: MEDIA_KIND.og,
        status: MEDIA_ASSET_STATUS.ready,
      },
    },
  };
}

export async function countMissingWhatsAppOg(): Promise<number> {
  const user = await requireSuperadminUser();
  if (!user) return 0;
  return prisma.sticker.count({ where: missingOgWhere() });
}

export type EnrichCounts = Record<EnrichSubject, number>;

/** Only items admins already approved; the rest are captioned on approval. */
const enrichable = {
  moderationStatus: MODERATION_STATUS.approved,
  processingStatus: PROCESSING_STATUS.ready,
};
const missingMeta: SearchMetaWhere = {
  ...enrichable,
  searchMetaStatus: {
    // "enriching" too: the in-process queue is lost on restart, and re-queuing
    // a job that is still active only wakes it.
    in: [
      SEARCH_META_STATUS.none,
      SEARCH_META_STATUS.stale,
      SEARCH_META_STATUS.enriching,
    ],
  },
};

async function countEnrich(where: SearchMetaWhere): Promise<EnrichCounts> {
  const [sticker, poster, clip, post] = await Promise.all(
    ENRICH_SUBJECTS.map((s) => countSearchMeta(s, where)),
  );
  return { sticker: sticker!, poster: poster!, clip: clip!, post: post! };
}

/** Items per type with no AI caption, and items a full redo would cover. */
export async function countSearchMetaWork(): Promise<{
  missing: EnrichCounts;
  all: EnrichCounts;
}> {
  const zero = { sticker: 0, poster: 0, clip: 0, post: 0 };
  const user = await requireSuperadminUser();
  if (!user) return { missing: zero, all: zero };
  const [missing, all] = await Promise.all([
    countEnrich(missingMeta),
    countEnrich(enrichable),
  ]);
  return { missing, all };
}

/** Stickers with ready gif or video media (format-matrix re-encode scope). */
function animatedMediaWhere() {
  return {
    media: {
      some: {
        kind: { in: [MEDIA_KIND.gif, MEDIA_KIND.video] },
        status: MEDIA_ASSET_STATUS.ready,
      },
    },
  };
}

export async function countAnimatedMediaStickers(): Promise<number> {
  const user = await requireSuperadminUser();
  if (!user) return 0;
  return prisma.sticker.count({ where: animatedMediaWhere() });
}

export async function reindexCatalogAction(
  _prev: LogsOpState,
  _formData: FormData,
): Promise<LogsOpState> {
  const user = await requireSuperadminUser();
  if (!user) return { error: "Forbidden" };
  if (!isMeiliConfigured()) {
    return {
      error: "Meilisearch is not configured (MEILI_HOST / MEILI_MASTER_KEY)",
    };
  }
  enqueueJob(JOB_TYPE.catalogReindex, CATALOG_REINDEX_SUBJECT_ID);
  return { ok: true, queued: 1 };
}

export async function backfillWhatsAppOgAction(
  _prev: LogsOpState,
  _formData: FormData,
): Promise<LogsOpState> {
  const user = await requireSuperadminUser();
  if (!user) return { error: "Forbidden" };

  const batch = 200;
  let queued = 0;
  let cursor: bigint | undefined;

  for (;;) {
    const rows = await prisma.sticker.findMany({
      where: {
        ...missingOgWhere(),
        ...(cursor ? { id: { gt: cursor } } : {}),
      },
      orderBy: { id: "asc" },
      take: batch,
      select: { id: true },
    });
    if (rows.length === 0) break;

    for (const row of rows) {
      await prisma.sticker.update({
        where: { id: row.id },
        data: {
          processingStatus: PROCESSING_STATUS.processing,
          processingError: null,
        },
      });
      enqueueCompositionEncode(row.id);
      queued += 1;
    }
    cursor = rows[rows.length - 1]!.id;
  }

  return { ok: true, queued };
}

async function queueEnrichWhere(where: SearchMetaWhere): Promise<number> {
  let queued = 0;
  for (const subject of ENRICH_SUBJECTS) {
    let cursor = BigInt(0);
    for (;;) {
      const rows = await listSearchMeta(
        subject,
        { ...where, id: { gt: cursor } },
        { take: 200 },
      );
      if (!rows.length) break;
      for (const row of rows) {
        await queueEnrich(subject, row.id);
        queued += 1;
      }
      cursor = rows[rows.length - 1]!.id;
    }
  }
  return queued;
}

/** Caption approved items that have no AI text yet. */
export async function enrichMissingSearchMetaAction(
  _prev: LogsOpState,
  _formData: FormData,
): Promise<LogsOpState> {
  const user = await requireSuperadminUser();
  if (!user) return { error: "Forbidden" };
  return { ok: true, queued: await queueEnrichWhere(missingMeta) };
}

/** Re-caption everything. Live text stays until each new draft is approved. */
export async function enrichAllSearchMetaAction(
  _prev: LogsOpState,
  _formData: FormData,
): Promise<LogsOpState> {
  const user = await requireSuperadminUser();
  if (!user) return { error: "Forbidden" };
  return { ok: true, queued: await queueEnrichWhere(enrichable) };
}

export async function reencodeAnimatedMediaAction(
  _prev: LogsOpState,
  _formData: FormData,
): Promise<LogsOpState> {
  const user = await requireSuperadminUser();
  if (!user) return { error: "Forbidden" };

  const batch = 200;
  let queued = 0;
  let cursor: bigint | undefined;

  for (;;) {
    const rows = await prisma.sticker.findMany({
      where: {
        ...animatedMediaWhere(),
        ...(cursor ? { id: { gt: cursor } } : {}),
      },
      orderBy: { id: "asc" },
      take: batch,
      select: { id: true },
    });
    if (rows.length === 0) break;

    for (const row of rows) {
      await prisma.sticker.update({
        where: { id: row.id },
        data: {
          processingStatus: PROCESSING_STATUS.processing,
          processingError: null,
        },
      });
      enqueueCompositionEncode(row.id);
      queued += 1;
    }
    cursor = rows[rows.length - 1]!.id;
  }

  return { ok: true, queued };
}
