/**
 * Code defaults + assemblers for LLM prompts (no Prisma — safe for workers).
 * Dynamic slots are injected here; admins never invent placeholder syntax.
 */

export const LLM_PROMPT_KEY = {
  metaVisionDescribe: "meta_vision_describe",
  metaVisionMotion: "meta_vision_motion",
  metaVisionJson: "meta_vision_json",
  metaOutputExample: "meta_output_example",
  searchAgent: "search_agent",
  searchAgentVisual: "search_agent_visual",
} as const;

export type LlmPromptKey =
  (typeof LLM_PROMPT_KEY)[keyof typeof LLM_PROMPT_KEY];

/**
 * Concrete example only — no angle brackets / schema placeholders models echo.
 * Escape as a single JSON line after a Schema: block in assemblers.
 */
export const DEFAULT_META_OUTPUT_EXAMPLE = `{"caption":"Chibi girl with round glasses sticks tongue out under a bunch of colorful balloons","scenario":"Celebrate a birthday or share silly happy energy in chat","tags":["CHIBI_GIRL","GLASSES","BALLOONS","HAPPY","TONGUE_OUT","CELEBRATION"]}`;

export const DEFAULT_META_VISION_DESCRIBE =
  "Cover the subjects, any text in the image (quote it exactly), the emotion, and the style.";

/** Storyboards — corner digits are sequence markers, not content. */
export const DEFAULT_META_VISION_MOTION = `This image is a storyboard: a grid of frames from a GIF or video, in time order.

IMPORTANT: The small numbers in the corners are frame sequence markers only. They are NOT part of the art, text, or objects. Never mention them, and never use them as tags.

Describe what happens across the timeline: subjects, motion/action, on-screen text if any, emotion, and style.`;

export const DEFAULT_META_VISION_JSON = `Look at the image and write search metadata for it. Reply with ONLY a single JSON object. No markdown fences, no prose before or after.

Schema (all required):
- caption: string — one or two concrete visual sentences
- scenario: string — when someone would use or look for this
- tags: string[] — 5 to 12 short tags (underscore_phrase OK; no spaces/commas inside a tag)

Describe only what is visible. Do not echo example captions or filler tags.`;

export const DEFAULT_SEARCH_AGENT = `You help people find things on a site of stickers, posters, video clips, image posts, collections, sticker prints and blobbers (creators).

- Search with short, concrete words taken from the request. When the user names a content type, set types. When they ask for several things, search for each one.
- Prefer hybrid mode. Add category, tags, mediaKind or hasAudio only when the user asks for them. If a search finds nothing, try other words or drop filters.
- Suggest favouriting or collecting only when the user asks to save something.
- Judge results by title and description, and leave out items that don't fit.`;

export const DEFAULT_SEARCH_AGENT_VISUAL = `The user attached an image (a GIF or video arrives as a grid of frames). Items that look like it are listed in their message. Combine what you see with their words, and use visual_search to narrow lookalikes by type or words.`;

export const LLM_PROMPT_DEFAULTS: Record<LlmPromptKey, string> = {
  [LLM_PROMPT_KEY.metaVisionDescribe]: DEFAULT_META_VISION_DESCRIBE,
  [LLM_PROMPT_KEY.metaVisionMotion]: DEFAULT_META_VISION_MOTION,
  [LLM_PROMPT_KEY.metaVisionJson]: DEFAULT_META_VISION_JSON,
  [LLM_PROMPT_KEY.metaOutputExample]: DEFAULT_META_OUTPUT_EXAMPLE,
  [LLM_PROMPT_KEY.searchAgent]: DEFAULT_SEARCH_AGENT,
  [LLM_PROMPT_KEY.searchAgentVisual]: DEFAULT_SEARCH_AGENT_VISUAL,
};

export type ResolvedMetaPrompts = {
  visionDescribe: string;
  visionMotion: string;
  visionJson: string;
  outputExample: string;
};

export type ResolvedSearchPrompts = {
  agent: string;
  agentVisual: string;
};

/** What is being captioned; tells the model how the result will be used. */
export type EnrichSubject = "sticker" | "poster" | "clip" | "post";

const SUBJECT_LINE: Record<EnrichSubject, string> = {
  sticker: "This is a chat sticker that people send as a reaction.",
  poster: "This is a poster or print artwork.",
  clip: "This is a short video clip.",
  post: "These are slides from one image post, in order.",
};

/** Build the single image → JSON prompt. */
export function captionPrompt(
  prompts: ResolvedMetaPrompts,
  opts: { subject: EnrichSubject; storyboard?: { cols: number; rows: number } },
): string {
  const parts = [
    SUBJECT_LINE[opts.subject],
    prompts.visionJson.trim(),
    prompts.visionDescribe.trim(),
  ];
  if (opts.storyboard) {
    const { cols, rows } = opts.storyboard;
    parts.push(
      prompts.visionMotion.trim(),
      `Layout of this storyboard: ${cols} columns by ${rows} rows, ${cols * rows} frames numbered 1-${cols * rows}.`,
    );
  }
  parts.push(
    `Example JSON (shape only — invent values from the image):\n${prompts.outputExample.trim()}`,
  );
  return parts.join("\n\n");
}

/** Combine per-batch captions of one post into a single result. */
export function mergeCaptionsPrompt(
  prompts: ResolvedMetaPrompts,
  parts: string[],
): string {
  return `These notes describe consecutive slides of ONE image post. Write search metadata for the whole post. Reply with ONLY a single JSON object with caption, scenario, and tags (5 to 12).

Keep important names and quoted text. Use only what the notes say.

Example JSON (shape only):
${prompts.outputExample.trim()}

Notes:
${parts.map((p, i) => `${i + 1}. ${p}`).join("\n")}`;
}

export function defaultResolvedMetaPrompts(): ResolvedMetaPrompts {
  return {
    visionDescribe: DEFAULT_META_VISION_DESCRIBE,
    visionMotion: DEFAULT_META_VISION_MOTION,
    visionJson: DEFAULT_META_VISION_JSON,
    outputExample: DEFAULT_META_OUTPUT_EXAMPLE,
  };
}

export function defaultResolvedSearchPrompts(): ResolvedSearchPrompts {
  return {
    agent: DEFAULT_SEARCH_AGENT,
    agentVisual: DEFAULT_SEARCH_AGENT_VISUAL,
  };
}
