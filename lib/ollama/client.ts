/**
 * The only Ollama HTTP client. Import-free: Dockerfile.worker copies this file
 * as is, so the app and remote workers send identical requests.
 */

export const DEFAULT_OLLAMA_MODEL = "qwen3.5:4b";

/** Explicit, because image tokens and tool results overflow Ollama's default. */
const DEFAULT_NUM_CTX = 8192;
const DEFAULT_TIMEOUT_MS = 180_000;

function baseUrl(): string {
  const u = process.env.OLLAMA_BASE_URL?.trim();
  if (!u) throw new Error("OLLAMA_BASE_URL is not set");
  return u.replace(/\/$/, "");
}

function headers(): Record<string, string> {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  const key = process.env.OLLAMA_API_KEY?.trim();
  if (key) h.Authorization = `Bearer ${key}`;
  return h;
}

export function isOllamaConfigured(): boolean {
  return Boolean(process.env.OLLAMA_BASE_URL?.trim());
}

/** One model for both roles; the per-role variables are optional overrides. */
export function ollamaModel(role: "vision" | "agent"): string {
  const override =
    role === "vision"
      ? process.env.OLLAMA_VISION_MODEL
      : process.env.OLLAMA_AGENT_MODEL;
  return (
    override?.trim() || process.env.OLLAMA_MODEL?.trim() || DEFAULT_OLLAMA_MODEL
  );
}

export type OllamaChatOptions = {
  /** Max new tokens (Ollama `num_predict`). */
  numPredict?: number;
  temperature?: number;
  repeatPenalty?: number;
  numCtx?: number;
};

export type OllamaToolDef = {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
};

export type ToolCall = {
  id?: string;
  function: { name: string; arguments: string | Record<string, unknown> };
};

export type ChatMessage = {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  /** Base64 image bytes, no data: prefix. */
  images?: string[];
  tool_calls?: ToolCall[];
  tool_name?: string;
};

export type OllamaChatInput = {
  model: string;
  messages: ChatMessage[];
  tools?: OllamaToolDef[];
  /** JSON schema the reply must match. */
  format?: Record<string, unknown>;
  /** Off unless asked: thinking spends the reply budget and leaves content empty. */
  think?: boolean;
  options?: OllamaChatOptions;
  timeoutMs?: number;
  signal?: AbortSignal;
};

export type OllamaChatResult = {
  content: string;
  toolCalls: ToolCall[];
  message: ChatMessage;
};

export function isOllamaRepeatLimitError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /token repeat limit/i.test(msg);
}

export async function ollamaChat(
  input: OllamaChatInput,
): Promise<OllamaChatResult> {
  const opt = input.options ?? {};
  const timeout = AbortSignal.timeout(input.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const res = await fetch(`${baseUrl()}/api/chat`, {
    method: "POST",
    headers: headers(),
    signal: input.signal ? AbortSignal.any([timeout, input.signal]) : timeout,
    body: JSON.stringify({
      model: input.model,
      stream: false,
      think: input.think ?? false,
      messages: input.messages,
      ...(input.tools?.length ? { tools: input.tools } : {}),
      ...(input.format ? { format: input.format } : {}),
      options: {
        num_ctx: opt.numCtx ?? DEFAULT_NUM_CTX,
        num_predict: opt.numPredict ?? 800,
        temperature: opt.temperature ?? 0.2,
        repeat_penalty: opt.repeatPenalty ?? 1.05,
      },
    }),
  });
  if (!res.ok) {
    throw new Error(`Ollama chat ${res.status}: ${await res.text()}`);
  }
  const data = (await res.json()) as {
    message?: { content?: string; tool_calls?: ToolCall[] };
    done_reason?: string;
  };
  const content = data.message?.content?.trim() ?? "";
  const toolCalls = data.message?.tool_calls ?? [];
  if (!content && !toolCalls.length && data.done_reason === "length") {
    throw new Error(
      `Ollama reply from ${input.model} hit the token limit before any answer`,
    );
  }
  return {
    content,
    toolCalls,
    message: {
      role: "assistant",
      content,
      ...(toolCalls.length ? { tool_calls: toolCalls } : {}),
    },
  };
}

export function parseToolArgs(
  args: string | Record<string, unknown>,
): Record<string, unknown> {
  if (typeof args === "object" && args) return args;
  try {
    const parsed: unknown = JSON.parse(String(args || "{}"));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}
