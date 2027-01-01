import { ollamaChat, ollamaModel } from "@/lib/ollama/client";

const PROMPT = `You read one message typed into the search box of a sticker and meme site. Decide whether the person may need help.

everyday: slang, a joke, a meme, or exaggerating about something small that the message names, such as homework, code, a game, traffic or the heat.
serious: they may really want to die, hurt themselves or give up on life, they feel worthless, unwanted or like a burden, they are being hurt, or they are worried about someone. A "lol" at the end doesn't make it everyday. If nothing small explains the words, or you aren't sure, answer serious.

Examples:
"this homework is murdering me" -> everyday
"i'm dying this video is so funny" -> everyday
"lol i'm deceased" -> everyday
"traffic today makes me want to scream and die" -> everyday
"i don't want to be alive" -> serious
"i can't take it any longer" -> serious
"no one would even miss me" -> serious
"kinda want to end it all lol" -> serious
"my sister keeps cutting herself" -> serious

First say in a few words what the person means, then give the verdict.`;

const SCHEMA = {
  type: "object",
  properties: {
    means: { type: "string" },
    verdict: { type: "string", enum: ["everyday", "serious"] },
  },
  required: ["means", "verdict"],
};

export type SupportVerdict = "everyday" | "serious";

/**
 * Asked on its own, without tools: inside the search conversation a small model
 * misses quiet hints and takes jokes literally. Null means it couldn't tell us,
 * so the caller decides which way to lean.
 */
export async function supportVerdict(
  q: string,
  signal?: AbortSignal,
): Promise<SupportVerdict | null> {
  try {
    const { content } = await ollamaChat({
      model: ollamaModel("agent"),
      messages: [
        { role: "system", content: PROMPT },
        { role: "user", content: JSON.stringify(q) },
      ],
      format: SCHEMA,
      options: { numPredict: 120, temperature: 0 },
      // Long enough for a cold model to load.
      timeoutMs: 15_000,
      signal,
    });
    const { verdict } = JSON.parse(content) as { verdict?: unknown };
    return verdict === "everyday" || verdict === "serious" ? verdict : null;
  } catch (err) {
    console.warn("support check failed:", err);
    return null;
  }
}
