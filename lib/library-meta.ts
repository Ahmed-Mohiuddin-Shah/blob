import { parseBlobberAttributionInput } from "@/lib/blobbers";
import { parseTagNames, parseVisibility } from "@/lib/composition";
import { prisma } from "@/lib/prisma";
import { slugify } from "@/lib/stickers";

export async function uniqueLibrarySlug(
  title: string,
  exists: (slug: string) => Promise<boolean>,
): Promise<string> {
  const baseSlug = slugify(title);
  let slug = baseSlug;
  for (let i = 0; i < 8; i++) {
    if (!(await exists(slug))) return slug;
    slug = `${baseSlug}-${Math.random().toString(36).slice(2, 7)}`;
  }
  return `${baseSlug}-${Date.now().toString(36)}`;
}

export async function upsertLibraryTags(
  kind: "poster" | "clip" | "post",
  id: bigint,
  tagNames: string[],
) {
  const { normalizeTagName, tagSlug } = await import("@/lib/stickers");
  if (kind === "poster") {
    await prisma.posterTag.deleteMany({ where: { posterId: id } });
  } else if (kind === "clip") {
    await prisma.clipTag.deleteMany({ where: { clipId: id } });
  } else {
    await prisma.postTag.deleteMany({ where: { postId: id } });
  }
  for (const name of tagNames) {
    const display = normalizeTagName(name);
    const tSlug = tagSlug(display);
    if (!tSlug || !display) continue;
    const tag = await prisma.tag.upsert({
      where: { slug: tSlug },
      create: { slug: tSlug, name: display },
      update: { name: display },
    });
    if (kind === "poster") {
      await prisma.posterTag.create({ data: { posterId: id, tagId: tag.id } });
    } else if (kind === "clip") {
      await prisma.clipTag.create({ data: { clipId: id, tagId: tag.id } });
    } else {
      await prisma.postTag.create({ data: { postId: id, tagId: tag.id } });
    }
  }
}

export async function parseLibraryCreateForm(
  form: FormData,
  user: {
    id: bigint;
    displayName: string;
    username: string;
  },
) {
  const title = String(form.get("title") ?? "").trim();
  if (!title || title.length > 200) {
    return { error: "title required (max 200)" } as const;
  }
  const description = String(form.get("description") ?? "").trim() || null;
  const visibility = parseVisibility(String(form.get("visibility") ?? "public"));
  const categoryIdRaw = String(form.get("categoryId") ?? "").trim();
  let categoryId: bigint | null = null;
  if (categoryIdRaw) {
    const cat = await prisma.category.findUnique({
      where: { id: BigInt(categoryIdRaw) },
    });
    if (!cat) return { error: "Invalid category" } as const;
    categoryId = cat.id;
  }
  const tagNames = parseTagNames(String(form.get("tags") ?? ""));
  const attribution = await parseBlobberAttributionInput({
    mode: String(form.get("attributionMode") ?? "self"),
    blobberId: String(form.get("blobberId") ?? ""),
    blobberDisplayName: String(form.get("blobberDisplayName") ?? ""),
    sourceUrl: String(form.get("sourceUrl") ?? ""),
    userId: user.id,
    userDisplayName: user.displayName,
    username: user.username,
  });
  if ("error" in attribution) return { error: attribution.error } as const;
  return {
    title,
    description,
    visibility,
    categoryId,
    tagNames,
    blobberId: attribution.blobberId,
    sourceUrl: attribution.sourceUrl,
  };
}
