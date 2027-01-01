import { isOllamaConfigured } from "@/lib/ollama/client";
import type { ProposedAction } from "@/lib/search/agent-types";
import { captionImages } from "@/lib/search/enrich-core";
import type {
  ResolvedMetaPrompts,
  ResolvedSearchPrompts,
} from "@/lib/search/prompt-defaults";
import { prepareSearchMedia } from "@/lib/search/prepare-media";
import { runAgentSearch } from "@/lib/search/run-agent";
import { runVisualSearch } from "@/lib/search/run-visual";
import { STICKER_GRID } from "@/lib/search/storyboard";
import { visionImageBase64 } from "@/lib/search/vision-image";
import type { EnrichResult } from "@/lib/search/vision-parse";

/** Caption media with draft prompts through the real pipeline (no DB write). */
export async function testMetaPrompts(
  prompts: ResolvedMetaPrompts,
  imageBytes: Buffer,
  mime = "image/jpeg",
): Promise<{
  result: EnrichResult | null;
  raw: string | null;
  processedImage?: string;
  error?: string;
}> {
  if (!isOllamaConfigured()) {
    return { result: null, raw: null, error: "OLLAMA_BASE_URL is not set" };
  }
  const prepared = await prepareSearchMedia({
    mime,
    data: imageBytes.toString("base64"),
  });
  if (!prepared.media) {
    return { result: null, raw: null, error: "media prepare failed" };
  }
  const isBoard = prepared.processedFromMotion;
  const image = isBoard
    ? prepared.media.data
    : await visionImageBase64(imageBytes);
  const processedImage = isBoard ? image : undefined;
  try {
    const { raw, ...result } = await captionImages({
      images: [image],
      subject: "sticker",
      prompts,
      storyboard: isBoard ? STICKER_GRID : undefined,
    });
    return { result, raw, processedImage };
  } catch (err) {
    return {
      result: null,
      raw: null,
      processedImage,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export type SearchPromptTest = {
  plan: { q: string; mode: string; filter: string };
  hits: Array<{ id?: string; title?: string; slug?: string }>;
  message: string;
  actions: ProposedAction[];
  supportNote: boolean;
  processedImage?: string;
  usedVisual?: boolean;
  agentSkipped?: boolean;
  planFallback?: boolean;
};

/** Run the real agent (or visual search) with draft prompts. */
export async function testSearchPrompts(
  prompts: ResolvedSearchPrompts,
  query: string,
  media: { mime: string; data: string } | null,
  userId: bigint,
): Promise<SearchPromptTest> {
  const q = query.trim();
  const visualOnly = Boolean(media && !q);
  const out = visualOnly
    ? {
        ...(await runVisualSearch({ q: "", media })),
        plan: { q: "", mode: "visual", filter: "" },
        message: "",
        actions: [],
        supportNote: false,
        planFallback: false,
      }
    : await runAgentSearch({ q, media, userId, prompts });
  return {
    plan: out.plan,
    hits: out.hits.slice(0, 12).map((h) => ({
      id: h.id,
      title: h.title ?? h.name ?? h.displayName,
      slug: h.slug,
    })),
    message: out.message,
    actions: out.actions,
    supportNote: out.supportNote,
    processedImage: out.processedImage,
    usedVisual: out.usedVisual,
    agentSkipped: visualOnly,
    planFallback: out.planFallback,
  };
}
