"use server";

import { headers } from "next/headers";
import { getSession } from "@/lib/auth";
import { canManageAdmins } from "@/lib/capabilities";
import { prisma } from "@/lib/prisma";
import { setResultsWithSupportNote } from "@/lib/search/config";
import {
  LLM_PROMPT_KEY,
  loadPromptFormBodies,
  metaPromptsFromDraft,
  searchPromptsFromDraft,
  upsertLlmPrompts,
} from "@/lib/search/prompts";
import {
  testMetaPrompts,
  testSearchPrompts,
  type SearchPromptTest,
} from "@/lib/search/prompt-test";

export type PromptApplyState = {
  ok?: boolean;
  error?: string;
};

export type MetaTestState = {
  ok?: boolean;
  error?: string;
  result?: {
    aiCaption: string;
    aiScenario: string;
    aiVisualTags: string[];
  } | null;
  raw?: string | null;
  processedImage?: string;
};

export type SearchTestState = {
  ok?: boolean;
  error?: string;
} & Partial<SearchPromptTest>;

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

export async function loadAdminPromptBodies() {
  const user = await requireSuperadminUser();
  if (!user) return null;
  return loadPromptFormBodies();
}

export async function applyMetaPromptsAction(
  _prev: PromptApplyState,
  formData: FormData,
): Promise<PromptApplyState> {
  const user = await requireSuperadminUser();
  if (!user) return { error: "Forbidden" };
  try {
    await upsertLlmPrompts(
      {
        [LLM_PROMPT_KEY.metaVisionDescribe]: String(
          formData.get("visionDescribe") ?? "",
        ),
        [LLM_PROMPT_KEY.metaVisionMotion]: String(
          formData.get("visionMotion") ?? "",
        ),
        [LLM_PROMPT_KEY.metaVisionJson]: String(
          formData.get("visionJson") ?? "",
        ),
        [LLM_PROMPT_KEY.metaOutputExample]: String(
          formData.get("outputExample") ?? "",
        ),
      },
      user.id,
    );
    return { ok: true };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : "Apply failed",
    };
  }
}

export async function applySearchPromptsAction(
  _prev: PromptApplyState,
  formData: FormData,
): Promise<PromptApplyState> {
  const user = await requireSuperadminUser();
  if (!user) return { error: "Forbidden" };
  try {
    await upsertLlmPrompts(
      {
        [LLM_PROMPT_KEY.searchAgent]: String(formData.get("agent") ?? ""),
        [LLM_PROMPT_KEY.searchAgentVisual]: String(
          formData.get("agentVisual") ?? "",
        ),
      },
      user.id,
    );
    return { ok: true };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : "Apply failed",
    };
  }
}

export async function applySupportNoteAction(
  _prev: PromptApplyState,
  formData: FormData,
): Promise<PromptApplyState> {
  const user = await requireSuperadminUser();
  if (!user) return { error: "Forbidden" };
  try {
    await setResultsWithSupportNote(formData.get("showResults") === "1", user.id);
    return { ok: true };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Save failed" };
  }
}

export async function testMetaPromptAction(
  _prev: MetaTestState,
  formData: FormData,
): Promise<MetaTestState> {
  const user = await requireSuperadminUser();
  if (!user) return { error: "Forbidden" };

  const photoData = String(formData.get("photoData") ?? "").trim();
  if (!photoData) {
    return { error: "Choose a media file to test" };
  }
  // Motion uploads can be larger than still JPEG handoffs.
  if (photoData.length > 12_000_000) {
    return { error: "File too large for prompt test (max ~8MB)" };
  }

  const photoMime = String(formData.get("photoMime") ?? "image/jpeg").trim();

  const prompts = metaPromptsFromDraft({
    visionDescribe: String(formData.get("visionDescribe") ?? ""),
    visionMotion: String(formData.get("visionMotion") ?? ""),
    visionJson: String(formData.get("visionJson") ?? ""),
    outputExample: String(formData.get("outputExample") ?? ""),
  });

  try {
    const buf = Buffer.from(photoData, "base64");
    if (!buf.length) return { error: "Invalid media data" };
    const out = await testMetaPrompts(prompts, buf, photoMime);
    if (out.error) {
      return {
        error: out.error,
        processedImage: out.processedImage,
      };
    }
    return {
      ok: true,
      result: out.result,
      raw: out.raw,
      processedImage: out.processedImage,
    };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : "Test failed",
    };
  }
}

export async function testSearchPromptAction(
  _prev: SearchTestState,
  formData: FormData,
): Promise<SearchTestState> {
  const user = await requireSuperadminUser();
  if (!user) return { error: "Forbidden" };

  const q = String(formData.get("q") ?? "").trim();
  const mediaData = String(formData.get("mediaData") ?? "").trim();
  const mediaMime = String(formData.get("mediaMime") ?? "").trim();
  const media =
    mediaData && mediaMime ? { mime: mediaMime, data: mediaData } : null;

  if (!q && !media) {
    return { error: "Enter a query and/or attach a visual" };
  }

  const prompts = searchPromptsFromDraft({
    agent: String(formData.get("agent") ?? ""),
    agentVisual: String(formData.get("agentVisual") ?? ""),
  });

  try {
    return { ok: true, ...(await testSearchPrompts(prompts, q, media, user.id)) };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : "Test failed",
    };
  }
}
