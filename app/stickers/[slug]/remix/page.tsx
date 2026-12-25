import { notFound, redirect } from "next/navigation";
import { remixDeepCopy } from "blob-editor/core";
import { StickerCreateForm } from "@/components/sticker-create-form";
import { canModerate, canUpload } from "@/lib/capabilities";
import { parseDocumentJson } from "@/lib/composition";
import { prisma } from "@/lib/prisma";
import { requireSessionUser } from "@/lib/require-user";
import { canAccessSticker } from "@/lib/stickers";

export const metadata = { title: "Remix" };

export default async function RemixPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const { user } = await requireSessionUser();
  if (!canUpload({ role: user.role, accountStatus: user.accountStatus })) {
    redirect("/profile");
  }

  const source = await prisma.sticker.findUnique({
    where: { slug },
    include: { composition: true },
  });
  if (!source?.composition?.currentRevisionId) notFound();

  const isAdmin = canModerate({
    role: user.role,
    accountStatus: user.accountStatus,
  });
  if (!canAccessSticker(source, { viewerId: user.id, isAdmin })) {
    notFound();
  }

  const revision = await prisma.compositionRevision.findUnique({
    where: { id: source.composition.currentRevisionId },
  });
  if (!revision) notFound();

  const document = remixDeepCopy(parseDocumentJson(revision.documentJson));

  const categories = await prisma.category.findMany({
    where: { parentId: null },
    orderBy: { sortOrder: "asc" },
  });

  return (
    <StickerCreateForm
      categories={categories.map((c) => ({
        id: c.id.toString(),
        name: c.name,
        slug: c.slug,
      }))}
      initialDocument={document}
      remixedFromStickerId={source.id.toString()}
      parentCompositionId={source.composition.id.toString()}
      defaultTitle={`Remix of ${source.title}`.slice(0, 200)}
      heading={`Remix ${source.title}`}
      cancelHref={`/stickers/${source.slug}`}
    />
  );
}
