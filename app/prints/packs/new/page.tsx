import { BackLink } from "@/components/back-link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { CreatePackForm } from "@/components/create-pack-form";
import { getSession, signInUrl } from "@/lib/auth";
import { canUpload } from "@/lib/capabilities";
import { prisma } from "@/lib/prisma";

export default async function NewPackPage({
  searchParams,
}: {
  searchParams: Promise<{ sheets?: string; packs?: string }>;
}) {
  const reqHeaders = await headers();
  const session = await getSession(
    new Request("http://localhost", { headers: reqHeaders }),
  );
  if (!session?.user?.id) {
    redirect(signInUrl({ redirectTo: "/prints/packs/new" }));
  }
  const user = await prisma.user.findUnique({
    where: { id: BigInt(session.user.id) },
  });
  if (
    !user ||
    !canUpload({ role: user.role, accountStatus: user.accountStatus })
  ) {
    redirect("/prints");
  }

  const sp = await searchParams;
  const initialSheetIds = (sp.sheets ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const initialPackIds = (sp.packs ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  return (
    <section className="mx-auto max-w-7xl px-5 pb-20 pt-6 sm:px-8 sm:pt-8">
      <BackLink href="/prints" label="Prints" />
      <h1 className="section-title mt-6">
        new sticker pack
      </h1>
      <p className="mt-2 text-sm text-secondary">
        Bundle at least two sheets. Packs store references to the original
        sheets and are always public.
      </p>
      <div className="mt-8">
        <CreatePackForm
          initialSheetIds={initialSheetIds}
          initialPackIds={initialPackIds}
        />
      </div>
    </section>
  );
}
