/** Draft AI meta shape stored in `aiMetaDraft` (JSON) on every captioned type. */

export type AiMetaDraft = {
  caption: string;
  scenario: string;
  tags: string[];
  /** Clip speech. Null when there is none. */
  transcript: string | null;
  /** Something the reviewer should know, e.g. transcription failed. */
  warning: string | null;
  updatedAt: string;
};

export function parseAiMetaDraft(raw: unknown): AiMetaDraft | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const caption = typeof o.caption === "string" ? o.caption : "";
  const scenario = typeof o.scenario === "string" ? o.scenario : "";
  const tags = Array.isArray(o.tags)
    ? o.tags.filter((t): t is string => typeof t === "string")
    : [];
  if (!caption.trim() && !scenario.trim() && tags.length === 0) return null;
  return {
    caption,
    scenario,
    tags,
    transcript: typeof o.transcript === "string" ? o.transcript : null,
    warning: typeof o.warning === "string" ? o.warning : null,
    updatedAt:
      typeof o.updatedAt === "string" ? o.updatedAt : new Date().toISOString(),
  };
}

export function draftFromEnrich(result: {
  aiCaption: string;
  aiScenario: string;
  aiVisualTags: string[];
  aiTranscript?: string | null;
  warning?: string | null;
}): AiMetaDraft {
  return {
    caption: result.aiCaption,
    scenario: result.aiScenario,
    tags: result.aiVisualTags,
    transcript: result.aiTranscript ?? null,
    warning: result.warning ?? null,
    updatedAt: new Date().toISOString(),
  };
}

export function hasLiveMeta(sticker: {
  aiCaption?: string | null;
  aiScenario?: string | null;
  aiVisualTags?: string | null;
}): boolean {
  if (sticker.aiCaption?.trim()) return true;
  if (sticker.aiScenario?.trim()) return true;
  return parseVisualTags(sticker.aiVisualTags).length > 0;
}

/** Read the JSON string array stored in `aiVisualTags`. */
export function parseVisualTags(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const tags: unknown = JSON.parse(raw);
    return Array.isArray(tags)
      ? tags.filter((t): t is string => typeof t === "string")
      : [];
  } catch {
    return [];
  }
}
