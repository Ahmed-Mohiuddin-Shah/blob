import { NextResponse } from "next/server";
import { liveCmsSnapshot } from "@/lib/blobbers";
import { findByIdOrSlug } from "@/lib/id-or-slug";
import { prisma } from "@/lib/prisma";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const blobber = await findByIdOrSlug(id, (where) => prisma.blobber.findUnique({
    where,
    include: {
      user: { select: { username: true } },
      socialLinks: { include: { socialLink: true } },
    },
  }));
  if (!blobber) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const live = liveCmsSnapshot(blobber);
  return NextResponse.json({
    id: blobber.id.toString(),
    ...live,
    username: blobber.user?.username ?? null,
    linked: blobber.userId != null,
  });
}
