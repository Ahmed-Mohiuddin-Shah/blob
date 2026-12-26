import { NextResponse } from "next/server";
import { canModerate, canUpload } from "@/lib/capabilities";
import { getGlass, getPublicPrismId, glassPublicObjectUrl } from "@/lib/glass";
import { canAccessLibraryItem } from "@/lib/library";
import {
  MODERATION_ACTION,
  MODERATION_STATUS,
  recordModerationEvent,
} from "@/lib/moderation";
import { prisma } from "@/lib/prisma";
import { sessionUser } from "@/lib/session-user";
import { PROCESSING_STATUS, VISIBILITY } from "@/lib/stickers";

export async function requireMember() {
  const user = await sessionUser();
  if (!user) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  if (!canUpload({ role: user.role, accountStatus: user.accountStatus })) {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return { user };
}

export async function requireAdmin() {
  const user = await sessionUser();
  if (
    !user ||
    !canModerate({ role: user.role, accountStatus: user.accountStatus })
  ) {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return { user };
}

export async function viewerFlags() {
  const user = await sessionUser();
  const isAdmin = !!(
    user && canModerate({ role: user.role, accountStatus: user.accountStatus })
  );
  return { user, isAdmin };
}

export function forbidAccess(
  row: Parameters<typeof canAccessLibraryItem>[0],
  viewerId: bigint | null,
  isAdmin: boolean,
) {
  if (!canAccessLibraryItem(row, { viewerId, isAdmin })) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return null;
}

const PUBLIC_CACHE =
  "public, max-age=604800, s-maxage=604800, stale-while-revalidate=2592000";
const PRIVATE_CACHE = "private, max-age=60";

export async function serveGlassBytes(opts: {
  objectId: string;
  prismId: string;
  mimeType: string;
  isPublic: boolean;
  downloadName?: string;
}) {
  if (opts.isPublic) {
    try {
      const publicPrismId = await getPublicPrismId();
      if (opts.prismId === publicPrismId) {
        const res = NextResponse.redirect(
          glassPublicObjectUrl(opts.objectId),
          302,
        );
        res.headers.set("Cache-Control", PUBLIC_CACHE);
        return res;
      }
    } catch {
      /* proxy */
    }
  }
  const glass = getGlass();
  const res = await glass.objects.download(opts.objectId);
  const buf = Buffer.from(await res.arrayBuffer());
  const headers: Record<string, string> = {
    "Content-Type": opts.mimeType || "application/octet-stream",
    "Cache-Control": opts.isPublic ? PUBLIC_CACHE : PRIVATE_CACHE,
  };
  if (opts.downloadName) {
    headers["Content-Disposition"] = `attachment; filename="${opts.downloadName}"`;
  }
  return new NextResponse(buf, { headers });
}

export async function linkGlassPublic(objectId: string, prismId: string) {
  const publicId = await getPublicPrismId();
  if (prismId === publicId) return publicId;
  const glass = getGlass();
  await glass.prisms.linkObject(publicId, objectId);
  try {
    await glass.prisms.unlinkObject(prismId, objectId);
  } catch {
    /* best-effort */
  }
  return publicId;
}

export async function approveLibraryItem(opts: {
  subjectType: string;
  id: bigint;
  title: string;
  processingStatus: string;
  moderationStatus: string;
  visibility: string;
  publishedAt: Date | null;
  adminId: bigint;
  linkPublic: () => Promise<void>;
  markApproved: () => Promise<void>;
  syncSearch: () => void;
}) {
  if (opts.moderationStatus === MODERATION_STATUS.approved) {
    return NextResponse.json({ ok: true, status: MODERATION_STATUS.approved });
  }
  if (opts.processingStatus !== PROCESSING_STATUS.ready) {
    return NextResponse.json(
      { error: "Still processing — wait until ready" },
      { status: 409 },
    );
  }
  if (opts.visibility === VISIBILITY.public) {
    await opts.linkPublic();
  }
  await opts.markApproved();
  await recordModerationEvent({
    subjectType: opts.subjectType,
    subjectId: opts.id,
    subjectTitle: opts.title,
    action: MODERATION_ACTION.approved,
    actorId: opts.adminId,
  });
  opts.syncSearch();
  return NextResponse.json({ ok: true, status: MODERATION_STATUS.approved });
}
