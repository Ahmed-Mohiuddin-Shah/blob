/**
 * Run one AI caption job from its payload. Shared by remote workers and the
 * in-process fallback; only the download function differs. No Prisma.
 */
import type { EnrichJobPayload } from "../jobs/payload-types";
import {
  extractSpeechWav,
  isWhisperConfigured,
  transcribeWav,
} from "../whisper/client";
import { captionImages } from "./enrich-core";
import {
  CLIP_GRID,
  STICKER_GRID,
  storyboardBase64,
  type StoryboardGrid,
} from "./storyboard";
import {
  VISION_DETAIL_EDGE,
  VISION_MAX_EDGE,
  visionImageBase64,
} from "./vision-image";
import type { EnrichResult } from "./vision-parse";

export type EnrichJobResult = EnrichResult & {
  aiTranscript: string | null;
  warning: string | null;
};

type Download = (glassObjectId: string) => Promise<Buffer>;
/** Wraps FFmpeg/canvas work so a host can keep it from overlapping encodes. */
type RunMedia = <T>(work: () => Promise<T>) => Promise<T>;

type PreparedImages = { images: string[]; storyboard?: StoryboardGrid };

async function prepareImages(
  payload: EnrichJobPayload,
  first: Buffer,
  download: Download,
): Promise<PreparedImages> {
  const edge =
    payload.subject === "sticker" ? VISION_MAX_EDGE : VISION_DETAIL_EDGE;

  if (payload.motion) {
    const grid = payload.subject === "clip" ? CLIP_GRID : STICKER_GRID;
    try {
      return {
        images: [
          await storyboardBase64(first, payload.sources[0]!.mimeType, grid),
        ],
        storyboard: grid,
      };
    } catch (err) {
      if (!payload.stillFallback) throw err;
      console.warn("storyboard failed, captioning the still:", err);
      const still = await download(payload.stillFallback.glassObjectId);
      return { images: [await visionImageBase64(still, edge)] };
    }
  }

  const images = [await visionImageBase64(first, edge)];
  for (const source of payload.sources.slice(1)) {
    images.push(
      await visionImageBase64(await download(source.glassObjectId), edge),
    );
  }
  return { images };
}

/** Speech is a bonus: a failure flags the draft instead of losing the caption. */
async function transcribe(
  video: Buffer,
  runMedia: RunMedia,
): Promise<{ aiTranscript: string | null; warning: string | null }> {
  if (!isWhisperConfigured()) {
    return {
      aiTranscript: null,
      warning: "Speech not transcribed: WHISPER_BASE_URL is not set",
    };
  }
  try {
    const wav = await runMedia(() => extractSpeechWav(video));
    return { aiTranscript: (await transcribeWav(wav)) || null, warning: null };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      aiTranscript: null,
      warning: `Speech not transcribed: ${message}`.slice(0, 500),
    };
  }
}

export async function runEnrich(
  payload: EnrichJobPayload,
  download: Download,
  runMedia: RunMedia = (work) => work(),
): Promise<EnrichJobResult> {
  const source = payload.sources[0];
  if (!source) throw new Error("Nothing to caption");
  const first = await download(source.glassObjectId);

  const prepared = await runMedia(() =>
    prepareImages(payload, first, download),
  );
  const { aiCaption, aiScenario, aiVisualTags } = await captionImages({
    ...prepared,
    subject: payload.subject,
    prompts: payload.prompts,
  });
  const speech =
    payload.subject === "clip" && payload.hasAudio
      ? await transcribe(first, runMedia)
      : { aiTranscript: null, warning: null };

  return { aiCaption, aiScenario, aiVisualTags, ...speech };
}
