import { PostersLibrary } from "@/components/posters-library";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { getSession, signInUrl } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { listBrowsePosters } from "@/lib/library-browse";

export const metadata: Metadata = {
  title: "Posters",
  description: "Browse BLOB posters and wallpapers.",
};

export default async function PostersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; ratio?: string }>;
}) {
  const sp = await searchParams;
  const initialQ = sp.q ?? "";
  const initialRatio = sp.ratio ?? "";
  const reqHeaders = await headers();
  const session = await getSession(
    new Request("http://localhost", { headers: reqHeaders }),
  );
  const signedIn = !!session?.user?.id;
  const userId = session?.user?.id ? BigInt(session.user.id) : null;
  const dbUser = userId
    ? await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, role: true, accountStatus: true },
      })
    : null;
  const { items, nextCursor } = await listBrowsePosters({
    q: initialQ,
    ratio: initialRatio,
    user: dbUser,
  });
  return (
    <PostersLibrary
      key={`${initialQ}\0${initialRatio}`}
      initialQ={initialQ}
      initialRatio={initialRatio}
      signedIn={signedIn}
      signInHref={signInUrl({ redirectTo: "/posters" })}
      initialItems={items}
      initialCursor={nextCursor}
    />
  );
}
