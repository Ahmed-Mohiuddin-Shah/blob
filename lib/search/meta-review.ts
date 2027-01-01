/** Admin review of AI search metadata, for every captioned type. */
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { enqueueJobAsync } from "@/lib/jobs/enqueue";
import { ENRICH_JOB } from "@/lib/jobs/types";
import { requireAdmin } from "@/lib/library-http";
import { logMeiliError } from "@/lib/processing-log";
import {
  SEARCH_META_STATUS,
  type SearchMetaStatus,
} from "@/lib/search/constants";
import { hasLiveMeta, parseVisualTags } from "@/lib/search/meta-draft";
import {
  getSearchMeta,
  parseEnrichSubject,
  updateSearchMeta,
  type SearchMetaRow,
} from "@/lib/search/meta-store";
import type { EnrichSubject } from "@/lib/search/prompt-defaults";
import {
  syncContainersOf,
  upsertBlobberSearch,
  upsertSubjectSearch,
} from "@/lib/search/sync";

/** Mark as enriching and queue the caption job. Live text stays searchable. */
export async function queueEnrich(
  subject: EnrichSubject,
  id: bigint,
): Promise<void> {
  await updateSearchMeta(subject, id, {
    searchMetaStatus: SEARCH_META_STATUS.enriching,
  });
  await enqueueJobAsync(ENRICH_JOB[subject], id);
}

/** New or changed content gets captioned when it is approved. */
export function needsEnrichOnApprove(status: string): boolean {
  return (
    status === SEARCH_META_STATUS.none || status === SEARCH_META_STATUS.stale
  );
}

type Target =
  | { error: NextResponse }
  | { subject: EnrichSubject; row: SearchMetaRow };

async function loadTarget(type: string, id: string): Promise<Target> {
  const gate = await requireAdmin();
  if ("error" in gate && gate.error) return { error: gate.error };
  const subject = parseEnrichSubject(type);
  if (!subject || !/^\d+$/.test(id)) {
    return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  }
  const row = await getSearchMeta(subject, BigInt(id));
  if (!row) {
    return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  }
  return { subject, row };
}

const done = (status: SearchMetaStatus) =>
  NextResponse.json({ ok: true, status });

const text = (next: unknown, current: string | null): string | null =>
  typeof next === "string" ? next.trim() || null : current;

/** Publish the reviewed text and reindex the item and whatever contains it. */
export async function approveSearchMeta(
  type: string,
  id: string,
  request: Request,
): Promise<NextResponse> {
  const target = await loadTarget(type, id);
  if ("error" in target) return target.error;
  const { subject, row } = target;
  const body = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;

  const tags = Array.isArray(body?.aiVisualTags)
    ? body.aiVisualTags.filter((t): t is string => typeof t === "string")
    : parseVisualTags(row.aiVisualTags);

  await updateSearchMeta(subject, row.id, {
    aiCaption: text(body?.aiCaption, row.aiCaption),
    aiScenario: text(body?.aiScenario, row.aiScenario),
    aiVisualTags: JSON.stringify(tags),
    aiTranscript: text(body?.aiTranscript, row.aiTranscript),
    aiMetaDraft: Prisma.DbNull,
    searchMetaStatus: SEARCH_META_STATUS.approved,
  });

  try {
    await upsertSubjectSearch(subject, row.id);
  } catch (err) {
    logMeiliError(`upsert ${subject} ${row.id}`, err);
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Search index update failed",
      },
      { status: 502 },
    );
  }
  void syncContainersOf(subject, row.id).catch((err) =>
    logMeiliError(`resync containers of ${subject} ${row.id}`, err),
  );
  if (row.blobberId) {
    void upsertBlobberSearch(row.blobberId).catch((err) =>
      logMeiliError(`upsert blobber ${row.blobberId}`, err),
    );
  }
  return done(SEARCH_META_STATUS.approved);
}

/** Discard the draft and keep what is live. */
export async function keepSearchMeta(
  type: string,
  id: string,
): Promise<NextResponse> {
  const target = await loadTarget(type, id);
  if ("error" in target) return target.error;
  const status = hasLiveMeta(target.row)
    ? SEARCH_META_STATUS.approved
    : SEARCH_META_STATUS.none;
  await updateSearchMeta(target.subject, target.row.id, {
    aiMetaDraft: Prisma.DbNull,
    searchMetaStatus: status,
  });
  return done(status);
}

export async function retrySearchMeta(
  type: string,
  id: string,
): Promise<NextResponse> {
  const target = await loadTarget(type, id);
  if ("error" in target) return target.error;
  await queueEnrich(target.subject, target.row.id);
  return done(SEARCH_META_STATUS.enriching);
}
