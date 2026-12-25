import { BlobbersDirectory } from "@/components/blobbers-directory";
import { PageTitle } from "@/components/page-title";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Blobbers",
  description: "Creators and attribution credits on BLOB.",
};

export default async function BlobbersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const sp = await searchParams;
  return (
    <section className="mx-auto max-w-7xl px-5 pb-20 sm:px-8">
      <PageTitle
        title="Blobbers"
        lead="Public credit profiles — artists, remixers, and sources behind the stickers."
      />
      <BlobbersDirectory initialQ={sp.q ?? ""} />
    </section>
  );
}
