/** Tools the search agent can call. Arguments come from a model: trust nothing. */
import type { OllamaToolDef } from "@/lib/ollama/client";
import { MAX_COLLECTION_ITEMS, parseCollectionItemType } from "@/lib/collections";
import { prisma } from "@/lib/prisma";
import type { ActionItem, ProposedAction } from "@/lib/search/agent-types";
import {
  buildClipSearchDoc,
  buildCollectionSearchDoc,
  buildPosterSearchDoc,
  buildPostSearchDoc,
  buildStickerSearchDoc,
} from "@/lib/search/documents";
import {
  CONTENT_TYPES,
  hitType,
  MEDIA_KIND_FILTERS,
  parseSearchFilters,
  type SearchFilters,
} from "@/lib/search/filters";
import { parseEnrichSubject } from "@/lib/search/meta-store";
import type { SearchMediaIn } from "@/lib/search/prepare-media";
import {
  meiliFederatedSearch,
  relatedItems,
  type FederatedHit,
} from "@/lib/search/query";
import { supportVerdict, type SupportVerdict } from "@/lib/search/support-check";

export type AgentTextMode = "keywords" | "hybrid" | "semantic";
const TEXT_MODES: readonly AgentTextMode[] = ["hybrid", "keywords", "semantic"];

const HITS_PER_CALL = 8;
const MAX_PRESENTED = 24;
const MAX_MESSAGE = 500;
const MAX_ACTIONS = 3;

export type AgentPlan = { q: string; mode: AgentTextMode; filter: string };

export type AgentContext = {
  /** The user's own words. */
  q: string;
  /** Ends the whole run when time is up. */
  signal?: AbortSignal;
  /** Session user. Never taken from the model. */
  userId: bigint | null;
  media: SearchMediaIn | null;
  /** Every item found so far, by ref such as "clip:12". */
  seen: Map<string, FederatedHit>;
  /** Ranked result lists, for the default ordering. */
  lists: FederatedHit[][];
  engine: "meili" | "prisma";
  facets?: Record<string, Record<string, number>>;
  plan: AgentPlan | null;
  actions: ProposedAction[];
  /** Does the user mean it? Null until asked, or if asking failed. */
  verdict: SupportVerdict | null;
  /** Show the helpline note. The page owns the wording. */
  supportNote: boolean;
  /** Set by present_results; ends the run. */
  answer: { message: string; hits: FederatedHit[] } | null;
};

export function createAgentContext(opts: {
  q: string;
  signal?: AbortSignal;
  userId: bigint | null;
  media: SearchMediaIn | null;
}): AgentContext {
  return {
    ...opts,
    seen: new Map(),
    lists: [],
    engine: "meili",
    plan: null,
    actions: [],
    verdict: null,
    supportNote: false,
    answer: null,
  };
}

const NOTE_SHOWN =
  "Shown with your message, above the results. Keep your message kind and short, and give no phone numbers. The page already offers cute cats with a button, so ask no questions and offer nothing.";

/**
 * Runs before the agent, which overlooks quiet hints. One and two word searches
 * skip it to stay fast; the agent can still ask for the note. Returns what to
 * tell the agent if the note is showing.
 */
export async function checkForDistress(ctx: AgentContext): Promise<string | null> {
  if (ctx.q.split(/\s+/).length < 3) return null;
  ctx.verdict = await supportVerdict(ctx.q, ctx.signal);
  if (ctx.verdict !== "serious") return null;
  ctx.supportNote = true;
  return `This person may be struggling. A note with a link to free helplines is already showing. ${NOTE_SHOWN}`;
}

/** Shown to the model, so it can correct itself. */
class ToolError extends Error {}

type Args = Record<string, unknown>;

export type AgentTool = {
  def: OllamaToolDef;
  available(ctx: AgentContext): boolean;
  /** Progress line shown to the user. */
  step(args: Args): string;
  run(ctx: AgentContext, args: Args): Promise<unknown>;
};

function def(
  name: string,
  description: string,
  properties: Record<string, unknown> = {},
  required: string[] = [],
): OllamaToolDef {
  return {
    type: "function",
    function: {
      name,
      description,
      parameters: { type: "object", properties, required },
    },
  };
}

const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

export function hitRef(hit: FederatedHit): string {
  return `${hitType(hit)}:${hit.id.replace(/^(clip|post)-/, "")}`;
}

const titleOf = (h: FederatedHit): string =>
  String(h.title ?? h.name ?? h.displayName ?? h.id);

/** What the model sees of a hit: enough to judge relevance, no more. */
function brief(hit: FederatedHit) {
  const caption = typeof hit.aiCaption === "string" ? hit.aiCaption : "";
  return {
    id: hitRef(hit),
    title: titleOf(hit),
    ...(caption ? { about: caption.slice(0, 120) } : {}),
  };
}

/** Remember a result list and describe it to the model. */
export function recordHits(
  ctx: AgentContext,
  result: {
    engine?: "meili" | "prisma";
    hits: FederatedHit[];
    facetDistribution?: AgentContext["facets"];
  },
) {
  for (const h of result.hits) ctx.seen.set(hitRef(h), h);
  ctx.lists.push(result.hits);
  if (result.engine) ctx.engine = result.engine;
  if (result.facetDistribution) ctx.facets = result.facetDistribution;
  return result.hits.length
    ? { results: result.hits.map(brief) }
    : { results: [], note: "Nothing found. Try other words or fewer filters." };
}

function seenHits(ctx: AgentContext, ids: unknown): FederatedHit[] {
  const refs = [
    ...new Set(
      (Array.isArray(ids) ? ids : [ids]).map(str).filter(Boolean),
    ),
  ];
  if (!refs.length) throw new ToolError("ids is empty. Use ids from results.");
  const unknown = refs.filter((r) => !ctx.seen.has(r));
  if (unknown.length) {
    throw new ToolError(
      `Unknown ids: ${unknown.slice(0, 10).join(", ")}. Use only ids returned by searches in this conversation.`,
    );
  }
  return refs.map((r) => ctx.seen.get(r)!);
}

function checkedFilters(args: Args): SearchFilters {
  const badType = (Array.isArray(args.types) ? args.types : [])
    .map(String)
    .find((t) => !(CONTENT_TYPES as readonly string[]).includes(t));
  if (badType) {
    throw new ToolError(
      `Unknown type "${badType}". Use any of: ${CONTENT_TYPES.join(", ")}.`,
    );
  }
  const kind = str(args.mediaKind);
  if (kind && !(MEDIA_KIND_FILTERS as readonly string[]).includes(kind)) {
    throw new ToolError(
      `Unknown mediaKind "${kind}". Use any of: ${MEDIA_KIND_FILTERS.join(", ")}.`,
    );
  }
  return parseSearchFilters({ ...args, mediaKind: kind || undefined });
}

/** Readable version of the filters for the progress panel. */
function describeFilters(f: SearchFilters): string {
  return Object.entries(f)
    .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : v}`)
    .join(" · ");
}

const FILTER_PROPS = {
  types: {
    type: "array",
    items: { type: "string", enum: CONTENT_TYPES },
    description: "Only these content types. Leave out to search everything.",
  },
  category: { type: "string", description: "Category slug." },
  tags: {
    type: "array",
    items: { type: "string" },
    description: "Match any of these tags.",
  },
  mediaKind: { type: "string", enum: MEDIA_KIND_FILTERS },
  hasAudio: { type: "boolean" },
};

const IDS = {
  type: "array",
  items: { type: "string" },
  description: 'Ids from results, such as "sticker:12" or "clip:5".',
};

const ITEM_BUILDERS = {
  sticker: buildStickerSearchDoc,
  poster: buildPosterSearchDoc,
  clip: buildClipSearchDoc,
  post: buildPostSearchDoc,
  collection: buildCollectionSearchDoc,
} as const;

/** Names used by the favourites and collections APIs. */
function actionItem(hit: FederatedHit): ActionItem {
  const type = hitType(hit);
  const isPack = type === "print" && hit.id.startsWith("pack-");
  return {
    subjectType:
      type === "print" ? (isPack ? "sticker_pack" : "sticker_sheet") : type,
    subjectId: hit.id.replace(/^[a-z]+-/, ""),
    title: titleOf(hit),
  };
}

export const AGENT_TOOLS: AgentTool[] = [
  {
    def: def(
      "search",
      "Search the site by text. Call it again with different words or types to cover a request.",
      {
        q: { type: "string", description: "What to look for, in a few words." },
        mode: {
          type: "string",
          enum: TEXT_MODES,
          description:
            "hybrid (default) mixes words and meaning; keywords for exact text or names; semantic for meaning only.",
        },
        ...FILTER_PROPS,
      },
      ["q"],
    ),
    available: () => true,
    step: (a) => `sniffing for “${str(a.q).slice(0, 80)}”…`,
    async run(ctx, args) {
      const q = str(args.q).slice(0, 200);
      if (!q) throw new ToolError("q is empty.");
      const mode = TEXT_MODES.find((m) => m === args.mode) ?? "hybrid";
      const filters = checkedFilters(args);
      ctx.plan = { q, mode, filter: describeFilters(filters) };
      return recordHits(
        ctx,
        await meiliFederatedSearch({ q, mode, filters, limit: HITS_PER_CALL }),
      );
    },
  },
  {
    def: def(
      "visual_search",
      "Find items that look like the image the user attached. Optional words and filters narrow it.",
      { q: { type: "string" }, ...FILTER_PROPS },
    ),
    available: (ctx) => Boolean(ctx.media),
    step: () => "sniffing lookalikes from your visual…",
    async run(ctx, args) {
      return recordHits(
        ctx,
        await meiliFederatedSearch({
          q: str(args.q).slice(0, 200),
          mode: "visual",
          media: ctx.media!,
          filters: checkedFilters(args),
          limit: HITS_PER_CALL,
        }),
      );
    },
  },
  {
    def: def(
      "find_similar",
      "Find items like one sticker, poster, clip or post from the results.",
      { id: { type: "string", description: 'Such as "poster:7".' } },
      ["id"],
    ),
    available: () => true,
    step: () => "looking for more like that one…",
    async run(ctx, args) {
      const hit = seenHits(ctx, args.id)[0]!;
      const subject = parseEnrichSubject(hitType(hit));
      if (!subject) {
        throw new ToolError("Works for stickers, posters, clips and posts only.");
      }
      const { subjectId } = actionItem(hit);
      return recordHits(ctx, {
        hits: await relatedItems(subject, BigInt(subjectId), HITS_PER_CALL),
      });
    },
  },
  {
    def: def(
      "list_categories_and_tags",
      "List category slugs and the most used tags. Call before filtering by category or tags.",
    ),
    available: () => true,
    step: () => "checking categories & tags…",
    async run() {
      const [categories, top] = await Promise.all([
        prisma.category.findMany({
          select: { slug: true, name: true },
          orderBy: { name: "asc" },
          take: 60,
        }),
        meiliFederatedSearch({ q: "", mode: "keywords", limit: 0 }),
      ]);
      const tags = Object.entries(top.facetDistribution?.tags ?? {})
        .sort((a, b) => b[1] - a[1])
        .slice(0, 40)
        .map(([name]) => name);
      return { categories, tags };
    },
  },
  {
    def: def(
      "get_item",
      "Read the details of one item from the results.",
      { id: { type: "string" } },
      ["id"],
    ),
    available: () => true,
    step: () => "reading the fine print…",
    async run(ctx, args) {
      const hit = seenHits(ctx, args.id)[0]!;
      const type = hitType(hit);
      if (!(type in ITEM_BUILDERS)) return brief(hit);
      // Builders return null unless the item is public and approved.
      const doc = await ITEM_BUILDERS[type as keyof typeof ITEM_BUILDERS](
        BigInt(actionItem(hit).subjectId),
      );
      if (!doc) throw new ToolError("That item is no longer available.");
      const d = doc as Record<string, unknown>;
      const pick = [
        "description",
        "category",
        "tags",
        "blobber",
        "aiCaption",
        "aiScenario",
        "aiVisualTags",
        "mediaKind",
        "hasAudio",
        "memberText",
      ];
      return {
        id: hitRef(hit),
        title: titleOf(hit),
        ...Object.fromEntries(
          pick
            .filter((k) => d[k] !== undefined && d[k] !== "")
            .map((k) => [
              k,
              typeof d[k] === "string" ? (d[k] as string).slice(0, 600) : d[k],
            ]),
        ),
      };
    },
  },
  {
    def: def(
      "list_my_collections",
      "List the user's own collections. Call before proposing add_to_collection.",
    ),
    available: (ctx) => ctx.userId !== null,
    step: () => "peeking at your collections…",
    async run(ctx) {
      const rows = await prisma.collection.findMany({
        where: { userId: ctx.userId! },
        orderBy: { updatedAt: "desc" },
        take: 40,
        select: { slug: true, name: true, _count: { select: { items: true } } },
      });
      return {
        collections: rows.map((c) => ({
          slug: c.slug,
          name: c.name,
          items: c._count.items,
        })),
        maxItems: MAX_COLLECTION_ITEMS,
      };
    },
  },
  {
    def: def(
      "propose_action",
      "Suggest saving found items. This changes nothing: the user sees a button and decides. Use only when the user asks to save, favourite or collect.",
      {
        action: {
          type: "string",
          enum: ["favourite", "add_to_collection", "create_collection"],
        },
        ids: IDS,
        collection_slug: {
          type: "string",
          description: "For add_to_collection, from list_my_collections.",
        },
        name: { type: "string", description: "For create_collection." },
      },
      ["action", "ids"],
    ),
    available: (ctx) => ctx.userId !== null,
    step: () => "drafting a suggestion for you…",
    async run(ctx, args) {
      if (ctx.actions.length >= MAX_ACTIONS) {
        throw new ToolError("Enough suggestions. Call present_results now.");
      }
      const hits = seenHits(ctx, args.ids);
      if (hits.length > MAX_COLLECTION_ITEMS) {
        throw new ToolError(`At most ${MAX_COLLECTION_ITEMS} items.`);
      }
      const items = hits.map(actionItem);
      const propose = (action: ProposedAction) => {
        ctx.actions.push(action);
        return { ok: true, note: "Shown to the user as a suggestion. Not done yet." };
      };

      if (args.action === "favourite") {
        if (items.some((i) => i.subjectType === "blobber")) {
          throw new ToolError("Blobbers can't be favourited.");
        }
        return propose({ type: "favourite", items });
      }
      if (items.some((i) => !parseCollectionItemType(i.subjectType))) {
        throw new ToolError("Collections can't hold blobbers or collections.");
      }
      if (args.action === "add_to_collection") {
        const collection = await prisma.collection.findFirst({
          where: { slug: str(args.collection_slug), userId: ctx.userId! },
          select: { slug: true, name: true },
        });
        if (!collection) {
          throw new ToolError(
            "No such collection of this user. Use a slug from list_my_collections.",
          );
        }
        return propose({ type: "add_to_collection", collection, items });
      }
      if (args.action === "create_collection") {
        const name = str(args.name).slice(0, 120);
        if (!name) throw new ToolError("name is required.");
        if (await prisma.collection.findUnique({ where: { name } })) {
          throw new ToolError("That collection name is taken. Pick another.");
        }
        return propose({ type: "create_collection", name, items });
      }
      throw new ToolError(
        "action must be favourite, add_to_collection or create_collection.",
      );
    },
  },
  {
    def: def(
      "show_support_note",
      "Show a short note with a link to free helplines. Call it when someone may be in distress, even if they only hint at it: suicidal thoughts, self-harm, abuse, hopelessness, feeling worthless, unwanted or a burden, or worry about someone else. If you aren't sure, call it: the wording is checked again before anything shows. Skip it for plain jokes, memes and ordinary moods.",
    ),
    available: () => true,
    step: () => "reading between the lines…",
    async run(ctx) {
      ctx.verdict ??= await supportVerdict(ctx.q, ctx.signal);
      // The agent was worried, so a failed check still shows the note.
      if (ctx.verdict === "everyday") {
        return {
          ok: true,
          note: "Not shown: this is an ordinary search. Search for what they want, and don't mention distress, support or helplines.",
        };
      }
      ctx.supportNote = true;
      return {
        ok: true,
        note: NOTE_SHOWN,
      };
    },
  },
  {
    def: def(
      "present_results",
      "Finish: show the best items, most relevant first, with one short sentence to the user.",
      { ids: IDS, message: { type: "string", description: "One or two sentences." } },
      ["ids", "message"],
    ),
    available: () => true,
    step: () => "picking the best ones…",
    async run(ctx, args) {
      ctx.answer = {
        hits: seenHits(ctx, args.ids).slice(0, MAX_PRESENTED),
        message: cleanMessage(args.message),
      };
      return { ok: true };
    },
  },
];

export function cleanMessage(raw: unknown): string {
  return str(raw).replace(/\s+/g, " ").slice(0, MAX_MESSAGE);
}

/** Run one call. Failures go back to the model instead of ending the search. */
export async function runAgentTool(
  ctx: AgentContext,
  name: string,
  args: Args,
  onStep: (label: string) => void,
): Promise<unknown> {
  const tool = AGENT_TOOLS.find((t) => t.def.function.name === name);
  if (!tool?.available(ctx)) return { error: `No tool called ${name}.` };
  onStep(tool.step(args));
  try {
    return await tool.run(ctx, args);
  } catch (err) {
    if (err instanceof ToolError) return { error: err.message };
    console.warn(`agent tool ${name} failed:`, err);
    return { error: `${name} failed. Try something else.` };
  }
}
