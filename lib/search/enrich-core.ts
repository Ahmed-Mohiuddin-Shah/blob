/**
 * Image(s) → search metadata. The one caption pipeline for the app, remote
 * workers and the admin prompt test. No Prisma — workers import it.
 */
import {
  isOllamaRepeatLimitError,
  ollamaChat,
  ollamaModel,
} from "../ollama/client";
import {
  captionPrompt,
  mergeCaptionsPrompt,
  type EnrichSubject,
  type ResolvedMetaPrompts,
} from "./prompt-defaults";
import {
  isSparseEnrich,
  normalizeVisualTags,
  parseVisionEnrichResult,
  type EnrichResult,
} from "./vision-parse";

/** Four 1024px slides plus the reply fit in the 8k context. */
export const IMAGES_PER_CALL = 4;

const CAPTION_SCHEMA = {
  type: "object",
  properties: {
    caption: { type: "string" },
    scenario: { type: "string" },
    tags: {
      type: "array",
      items: { type: "string" },
      minItems: 5,
      maxItems: 12,
    },
  },
  required: ["caption", "scenario", "tags"],
} as const;

const RETRY_NOTE =
  "Your previous reply was incomplete. Fill caption, scenario, and at least 5 tags.";

export type CaptionOutcome = EnrichResult & { raw: string };

async function askForMeta(
  prompt: string,
  images?: string[],
): Promise<CaptionOutcome> {
  const model = ollamaModel("vision");
  let problem = "";
  for (const content of [prompt, `${prompt}\n\n${RETRY_NOTE}`]) {
    let raw: string;
    try {
      const reply = await ollamaChat({
        model,
        messages: [
          { role: "user", content, ...(images?.length ? { images } : {}) },
        ],
        format: CAPTION_SCHEMA,
      });
      raw = reply.content;
    } catch (err) {
      if (!isOllamaRepeatLimitError(err)) throw err;
      problem = "model got stuck repeating itself";
      continue;
    }
    try {
      const result = parseVisionEnrichResult(raw);
      if (!isSparseEnrich(result)) return { ...result, raw };
      problem = "scenario or tags missing";
    } catch (err) {
      problem = err instanceof Error ? err.message : String(err);
    }
  }
  throw new Error(`Caption failed (${model}): ${problem}`);
}

export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Caption one item from all of its images (base64 JPEG). */
export async function captionImages(input: {
  images: string[];
  subject: EnrichSubject;
  prompts: ResolvedMetaPrompts;
  storyboard?: { cols: number; rows: number };
}): Promise<CaptionOutcome> {
  if (!input.images.length) throw new Error("No images to caption");
  const prompt = captionPrompt(input.prompts, {
    subject: input.subject,
    storyboard: input.storyboard,
  });
  const parts: CaptionOutcome[] = [];
  for (const images of chunk(input.images, IMAGES_PER_CALL)) {
    parts.push(await askForMeta(prompt, images));
  }
  if (parts.length === 1) return parts[0]!;

  const merged = await askForMeta(
    mergeCaptionsPrompt(
      input.prompts,
      parts.map(
        (p) =>
          `${p.aiCaption} Use: ${p.aiScenario} Tags: ${p.aiVisualTags.join(", ")}`,
      ),
    ),
  );
  // The merge may drop a slide's tags; keep every one the model saw.
  return {
    ...merged,
    aiVisualTags: normalizeVisualTags([
      ...merged.aiVisualTags,
      ...parts.flatMap((p) => p.aiVisualTags),
    ]),
  };
}
