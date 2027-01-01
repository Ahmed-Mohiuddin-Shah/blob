/**
 * Old approved text next to what the current model writes, for a person to judge
 * before "Redo all captions". Saves nothing to the database.
 *
 *   npx tsx scripts/compare-captions.ts [count=30] [type=sticker] > captions.md
 *
 * Needs the app's .env: DATABASE_URL, GLASS_*, OLLAMA_*.
 */
import "dotenv/config";
import { getGlass } from "../lib/glass";
import { buildEnrichPayload } from "../lib/jobs/payload";
import { ollamaModel } from "../lib/ollama/client";
import { prisma } from "../lib/prisma";
import { runEnrich } from "../lib/search/enrich-run";
import { parseVisualTags } from "../lib/search/meta-draft";
import { listSearchMeta, parseEnrichSubject } from "../lib/search/meta-store";

async function main() {
  const count = Number(process.argv[2] ?? 30) || 30;
  const subject = parseEnrichSubject(process.argv[3] ?? "sticker");
  if (!subject) throw new Error("type must be sticker, poster, clip or post");

  const rows = await listSearchMeta(
    subject,
    { moderationStatus: "approved", processingStatus: "ready" },
    { take: 2000 },
  );
  const captioned = rows.filter((r) => r.aiCaption);
  // Spread over the whole library, not just the oldest items.
  const step = Math.max(1, Math.floor(captioned.length / count));
  const sample = captioned.filter((_, i) => i % step === 0).slice(0, count);

  console.log(`# ${sample.length} ${subject} captions: old vs ${ollamaModel("vision")}\n`);
  for (const row of sample) {
    console.log(`## ${row.title} (/${subject}s/${row.slug})\n`);
    console.log(`**Old:** ${row.aiCaption}  \n_Use:_ ${row.aiScenario ?? ""}  \n_Tags:_ ${parseVisualTags(row.aiVisualTags).join(", ")}\n`);
    const started = Date.now();
    try {
      const next = await runEnrich(
        await buildEnrichPayload(subject, row.id),
        async (id) => {
          const res = await getGlass().objects.download(id);
          return Buffer.from(await res.arrayBuffer());
        },
      );
      console.log(`**New** (${((Date.now() - started) / 1000).toFixed(1)} s): ${next.aiCaption}  \n_Use:_ ${next.aiScenario}  \n_Tags:_ ${next.aiVisualTags.join(", ")}\n`);
    } catch (err) {
      console.log(`**New: failed.** ${err instanceof Error ? err.message : err}\n`);
    }
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
