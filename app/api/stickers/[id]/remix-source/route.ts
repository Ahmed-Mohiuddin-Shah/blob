import { NextResponse } from "next/server";
import { remixDeepCopy } from "blob-editor/core";
import { canModerate, canUpload } from "@/lib/capabilities";
import { parseDocumentJson } from "@/lib/composition";
import { findByIdOrSlug } from "@/lib/id-or-slug";
import { prisma } from "@/lib/prisma";
import { sessionUser } from "@/lib/session-user";
import { canAccessSticker } from "@/lib/stickers";

/**
 * What the remix page starts from, for non-Next clients. Creates nothing: the
 * remix is saved with POST /api/stickers. Same access rules as the page.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await sessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!canUpload({ role: user.role, accountStatus: user.accountStatus })) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  const source = await findByIdOrSlug(id, (where) =>
    prisma.sticker.findUnique({
      where,
      include: { composition: true, blobber: { select: { userId: true } } },
    }),
  );
  const isAdmin = canModerate({
    role: user.role,
    accountStatus: user.accountStatus,
  });
  const revisionId = source?.composition?.currentRevisionId;
  const revision =
    source &&
    revisionId &&
    canAccessSticker(
      { ...source, blobberUserId: source.blobber?.userId ?? null },
      { viewerId: user.id, isAdmin },
    )
      ? await prisma.compositionRevision.findUnique({
          where: { id: revisionId },
        })
      : null;
  if (!source?.composition || !revision) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return NextResponse.json({
    document: remixDeepCopy(parseDocumentJson(revision.documentJson)),
    compositionId: source.composition.id.toString(),
    title: `Remix of ${source.title}`.slice(0, 200),
  });
}
