import { notFound, redirect } from "next/navigation";
import { StickerComposeForm } from "@/components/sticker-compose-form";
import { canModerate, canUpload } from "@/lib/capabilities";
import { prisma } from "@/lib/prisma";
import { requireSessionUser } from "@/lib/require-user";
import { canOwnerEditSticker, isStickerEditor } from "@/lib/stickers";

export const metadata = { title: "Edit sticker" };

export default async function ComposePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const { user } = await requireSessionUser();
  if (!canUpload({ role: user.role, accountStatus: user.accountStatus })) {
    redirect("/profile");
  }

  const sticker = await prisma.sticker.findUnique({
    where: { slug },
    include: {
      composition: true,
      blobber: { select: { userId: true } },
    },
  });
  if (!sticker?.composition?.currentRevisionId) notFound();

  const isEditor = isStickerEditor(
    sticker,
    user.id,
    sticker.blobber?.userId ?? null,
  );
  const isAdmin = canModerate({
    role: user.role,
    accountStatus: user.accountStatus,
  });
  if (!isEditor && !isAdmin) notFound();

  if (!canOwnerEditSticker(sticker.moderationStatus)) {
    redirect(`/stickers/${sticker.slug}`);
  }

  const revision = await prisma.compositionRevision.findUnique({
    where: { id: sticker.composition.currentRevisionId },
  });
  if (!revision) notFound();

  return (
    <StickerComposeForm
      stickerId={sticker.id.toString()}
      title={sticker.title}
      detailHref={`/stickers/${sticker.slug}`}
      initialDocument={revision.documentJson}
    />
  );
}
