/** Search settings that admins can change. */
import { prisma } from "@/lib/prisma";

const KEY = "default";

/** Show search results under the agent's support note? On unless turned off. */
export async function resultsWithSupportNote(): Promise<boolean> {
  try {
    const row = await prisma.searchConfig.findUnique({ where: { key: KEY } });
    return row?.resultsWithSupportNote ?? true;
  } catch (err) {
    // The note must still reach the user.
    console.warn("search config unavailable:", err);
    return true;
  }
}

export async function setResultsWithSupportNote(
  value: boolean,
  updatedById: bigint,
): Promise<void> {
  const data = { resultsWithSupportNote: value, updatedById };
  await prisma.searchConfig.upsert({
    where: { key: KEY },
    create: { key: KEY, ...data },
    update: data,
  });
}
