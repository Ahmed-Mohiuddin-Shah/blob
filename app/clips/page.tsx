import { ClipsLibrary } from "@/components/clips-library";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { getSession, signInUrl } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { listBrowseClipsAndPosts } from "@/lib/library-browse";

export const metadata: Metadata = {
  title: "Clips",
  description: "Browse BLOB clips and posts.",
};

export default async function ClipsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; kind?: string }>;
}) {
  const sp = await searchParams;
  const initialQ = sp.q ?? "";
  const initialKind = sp.kind === "videos" || sp.kind === "posts" ? sp.kind : "all";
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
  const { items, nextCursor } = await listBrowseClipsAndPosts({
    q: initialQ,
    kind: initialKind,
    user: dbUser,
  });
  return (
    <ClipsLibrary
      key={`${initialQ}\0${initialKind}`}
      initialQ={initialQ}
      initialKind={initialKind}
      signedIn={signedIn}
      signInHref={signInUrl({ redirectTo: "/clips" })}
      initialItems={items as never}
      initialCursor={nextCursor}
    />
  );
}
