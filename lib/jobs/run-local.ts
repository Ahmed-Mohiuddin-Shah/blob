import { processCompositionEncode } from "@/lib/composition-encode";
import { enrichSubjectOf, JOB_TYPE, type JobType } from "@/lib/jobs/types";
import {
  processClip,
  processPostThumbs,
  processPoster,
} from "@/lib/library-process";
import { processPackEncode, processSheetEncode } from "@/lib/print-encode";
import { processEnrichLocal } from "@/lib/search/enrich";
import { reindexCatalogSearch } from "@/lib/search/reindex";

/** Run encode / enrich / catalog reindex cores in-process (local fallback only). */
export async function runLocalJob(
  type: JobType,
  subjectId: bigint,
): Promise<void> {
  if (type === JOB_TYPE.compositionEncode) {
    await processCompositionEncode(subjectId);
    return;
  }
  if (type === JOB_TYPE.sheetEncode) {
    await processSheetEncode(subjectId);
    return;
  }
  const enrichSubject = enrichSubjectOf(type);
  if (enrichSubject) {
    await processEnrichLocal(enrichSubject, subjectId);
    return;
  }
  if (type === JOB_TYPE.catalogReindex) {
    await reindexCatalogSearch();
    return;
  }
  if (type === JOB_TYPE.posterProcess) {
    await processPoster(subjectId);
    return;
  }
  if (type === JOB_TYPE.clipEncode) {
    await processClip(subjectId);
    return;
  }
  if (type === JOB_TYPE.postThumbs) {
    await processPostThumbs(subjectId);
    return;
  }
  await processPackEncode(subjectId);
}
