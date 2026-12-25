import { redirect } from "next/navigation";
import { StickerCreateForm } from "@/components/sticker-create-form";
import { canUpload } from "@/lib/capabilities";
import { prisma } from "@/lib/prisma";
import { requireSessionUser } from "@/lib/require-user";

export const metadata = { title: "Create a sticker" };

export default async function UploadPage() {
  const { user } = await requireSessionUser();
  if (!canUpload({ role: user.role, accountStatus: user.accountStatus })) {
    redirect("/profile");
  }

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
    />
  );
}
