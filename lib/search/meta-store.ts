/** Same search-metadata columns on four tables, behind one interface. */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { SearchMetaStatus } from "@/lib/search/constants";
import type { EnrichSubject } from "@/lib/search/prompt-defaults";

export const ENRICH_SUBJECTS: readonly EnrichSubject[] = [
  "sticker",
  "poster",
  "clip",
  "post",
];

export function parseEnrichSubject(raw: unknown): EnrichSubject | null {
  return ENRICH_SUBJECTS.find((s) => s === raw) ?? null;
}

export type SearchMetaRow = {
  id: bigint;
  title: string;
  slug: string;
  blobberId: bigint | null;
  searchMetaStatus: string;
  aiCaption: string | null;
  aiScenario: string | null;
  aiVisualTags: string | null;
  aiMetaDraft: Prisma.JsonValue | null;
  /** Clips only. */
  aiTranscript: string | null;
  updatedAt: Date;
};

export type SearchMetaUpdate = {
  searchMetaStatus?: SearchMetaStatus;
  aiCaption?: string | null;
  aiScenario?: string | null;
  aiVisualTags?: string | null;
  aiMetaDraft?: Prisma.InputJsonValue | typeof Prisma.DbNull;
  /** Ignored unless the subject is a clip. */
  aiTranscript?: string | null;
  searchIndexedAt?: Date;
};

export type SearchMetaWhere = {
  id?: bigint | { gt: bigint };
  searchMetaStatus?: { in: SearchMetaStatus[] } | SearchMetaStatus;
  moderationStatus?: string;
  processingStatus?: string;
};

type Delegate = {
  findMany(args: {
    where: SearchMetaWhere;
    orderBy: { id: "asc" } | { updatedAt: "asc" };
    take: number;
    skip?: number;
    select: Record<string, true>;
  }): Promise<Omit<SearchMetaRow, "aiTranscript">[]>;
  count(args: { where: SearchMetaWhere }): Promise<number>;
  update(args: { where: { id: bigint }; data: SearchMetaUpdate }): Promise<unknown>;
};

/** Prisma types each table separately, so their shared columns need a cast. */
function table(subject: EnrichSubject): Delegate {
  const tables = {
    sticker: prisma.sticker,
    poster: prisma.poster,
    clip: prisma.clip,
    post: prisma.post,
  };
  return tables[subject] as unknown as Delegate;
}

const SELECT = {
  id: true,
  title: true,
  slug: true,
  blobberId: true,
  searchMetaStatus: true,
  aiCaption: true,
  aiScenario: true,
  aiVisualTags: true,
  aiMetaDraft: true,
  updatedAt: true,
} as const;

export async function listSearchMeta(
  subject: EnrichSubject,
  where: SearchMetaWhere,
  page: {
    take: number;
    skip?: number;
    orderBy?: { id: "asc" } | { updatedAt: "asc" };
  },
): Promise<SearchMetaRow[]> {
  const rows = await table(subject).findMany({
    where,
    orderBy: page.orderBy ?? { id: "asc" },
    take: page.take,
    skip: page.skip,
    select: { ...SELECT, ...(subject === "clip" ? { aiTranscript: true } : {}) },
  });
  return rows.map((r) => ({ aiTranscript: null, ...r }));
}

export async function getSearchMeta(
  subject: EnrichSubject,
  id: bigint,
): Promise<SearchMetaRow | null> {
  const [row] = await listSearchMeta(subject, { id }, { take: 1 });
  return row ?? null;
}

export function countSearchMeta(
  subject: EnrichSubject,
  where: SearchMetaWhere,
): Promise<number> {
  return table(subject).count({ where });
}

export async function updateSearchMeta(
  subject: EnrichSubject,
  id: bigint,
  data: SearchMetaUpdate,
): Promise<void> {
  const { aiTranscript, ...shared } = data;
  await table(subject).update({
    where: { id },
    data:
      subject === "clip" && aiTranscript !== undefined
        ? { ...shared, aiTranscript }
        : shared,
  });
}
