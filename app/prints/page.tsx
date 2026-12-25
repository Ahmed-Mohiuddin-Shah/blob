import Link from "next/link";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { getSession, signInUrl } from "@/lib/auth";
import { canUpload } from "@/lib/capabilities";
import { PRINT_STATUS } from "@/lib/prints";
import { prisma } from "@/lib/prisma";
import { PageTitle } from "@/components/page-title";
import { PrintsLibrary } from "@/components/prints-library";

export const metadata: Metadata = {
  title: "Prints",
  description: "Printable sticker sheets and packs on BLOB.",
};

export default async function PrintsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  const reqHeaders = await headers();
  const session = await getSession(
    new Request("http://localhost", { headers: reqHeaders }),
  );
  let canCreate = false;
  let sheetCount = 0;
  if (session?.user?.id) {
    const user = await prisma.user.findUnique({
      where: { id: BigInt(session.user.id) },
    });
    if (user) {
      canCreate = canUpload({
        role: user.role,
        accountStatus: user.accountStatus,
      });
      sheetCount = await prisma.stickerSheet.count({
        where: { status: PRINT_STATUS.ready },
      });
    }
  } else {
    sheetCount = await prisma.stickerSheet.count({
      where: { status: PRINT_STATUS.ready },
    });
  }

  const signInHref = signInUrl({ redirectTo: "/prints" });

  return (
    <section className="mx-auto max-w-7xl px-5 pb-20 sm:px-8">
      <PageTitle
        title="Prints"
        lead="Lay stickers on a printable page, then bundle sheets into packs. Sheets and packs are always public and stay in the library."
      >
        <div className="mt-6 flex flex-wrap gap-3">
          {canCreate ? (
            <>
              <Link href="/prints/sheets/new" className="btn btn-accent">
                Create sticker sheet
              </Link>
              {sheetCount < 2 ? (
                <p className="self-center text-sm text-secondary">
                  Packs need at least 2 ready sheets in the library.
                </p>
              ) : (
                <Link href="/prints/packs/new" className="btn btn-quiet">
                  Create sticker pack
                </Link>
              )}
            </>
          ) : (
            <Link href={signInHref} className="btn btn-solid">
              Sign in to create
            </Link>
          )}
        </div>
      </PageTitle>
      <PrintsLibrary
        signedIn={!!session?.user?.id}
        signInHref={signInHref}
        initialQ={q ?? ""}
      />
    </section>
  );
}
