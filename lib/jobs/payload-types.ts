/**
 * Job payload shapes shared by control plane and remote workers.
 * Keep this file free of prisma / glass — workers import these types only.
 */

import type { EnrichSubject, ResolvedMetaPrompts } from "../search/prompt-defaults";
import { JOB_TYPE, type EnrichJobType } from "./types";

export type CompositionJobPayload = {
  kind: typeof JOB_TYPE.compositionEncode;
  stickerId: string;
  slug: string;
  title: string;
  revisionId: string;
  documentJson: unknown;
  maxDurationMs: number | null;
  muteGif: boolean;
  prismId: string | null;
  assets: Array<{
    id: string;
    glassObjectId: string;
    mimeType: string;
  }>;
};

export type SheetJobPayload = {
  kind: typeof JOB_TYPE.sheetEncode;
  sheetId: string;
  slug: string;
  name: string;
  printDocumentJson: unknown;
  prismId: string;
  stickers: Array<{
    stickerId: string;
    glassObjectId: string;
    mimeType: string;
  }>;
};

export type PackJobPayload = {
  kind: typeof JOB_TYPE.packEncode;
  packId: string;
  slug: string;
  name: string;
  prismId: string;
  sheets: Array<{
    sheetId: string;
    status: string;
    pngGlassObjectId: string | null;
    pdfGlassObjectId: string | null;
  }>;
};

export type EnrichSource = { glassObjectId: string; mimeType: string };

export type EnrichJobPayload = {
  kind: EnrichJobType;
  subject: EnrichSubject;
  subjectId: string;
  title: string;
  /**
   * `motion` is set from the content type, never guessed from MIME: poster and
   * slide derivatives are WebP, which would otherwise look like animation.
   */
  motion: boolean;
  /** One source, or every slide of a post in order. */
  sources: EnrichSource[];
  /** Still to caption when the motion source cannot be decoded. */
  stillFallback: EnrichSource | null;
  hasAudio: boolean;
  /** Resolved at claim time (worker is Prisma-free). */
  prompts: ResolvedMetaPrompts;
};

/** App-local only — never sent to remote workers. */
export type CatalogReindexJobPayload = {
  kind: typeof JOB_TYPE.catalogReindex;
};

export type JobPayload =
  | CompositionJobPayload
  | SheetJobPayload
  | PackJobPayload
  | EnrichJobPayload
  | CatalogReindexJobPayload;
