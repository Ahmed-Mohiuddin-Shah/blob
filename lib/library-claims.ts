import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { getSession } from "@/lib/auth";
import {
  CLAIM_REASONS,
  CLAIM_STATUS,
  isHttpUrl,
  type ClaimReason,
} from "@/lib/attribution";
import { normalizeBlobberName } from "@/lib/blobbers";
import { canModerate } from "@/lib/capabilities";
import { findByIdOrSlug } from "@/lib/id-or-slug";
import { canAccessLibraryItem } from "@/lib/library";
import {
  MODERATION_ACTION,
  MODERATION_SUBJECT,
  recordModerationEvent,
} from "@/lib/moderation";
import { prisma } from "@/lib/prisma";
import { ACCOUNT_STATUS } from "@/lib/roles";

type Kind = "poster" | "clip" | "post";

async function sessionUser() {
  const reqHeaders = await headers();
  const session = await getSession(
    new Request("http://localhost", { headers: reqHeaders }),
  );
  if (!session?.user?.id) return null;
  return prisma.user.findUnique({ where: { id: BigInt(session.user.id) } });
}

async function load(kind: Kind, id: string) {
  if (kind === "poster") {
    return findByIdOrSlug(id, (where) =>
      prisma.poster.findUnique({
        where,
        include: { blobber: { select: { userId: true } } },
      }),
    );
  }
  if (kind === "clip") {
    return findByIdOrSlug(id, (where) =>
      prisma.clip.findUnique({
        where,
        include: { blobber: { select: { userId: true } } },
      }),
    );
  }
  return findByIdOrSlug(id, (where) =>
    prisma.post.findUnique({
      where,
      include: { blobber: { select: { userId: true } } },
    }),
  );
}

export async function submitLibraryClaim(
  kind: Kind,
  request: Request,
  id: string,
) {
  const user = await sessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (user.accountStatus !== ACCOUNT_STATUS.active) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const row = await load(kind, id);
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const isAdmin = canModerate({
    role: user.role,
    accountStatus: user.accountStatus,
  });
  if (
    !canAccessLibraryItem(
      { ...row, blobberUserId: row.blobber?.userId ?? null },
      { viewerId: user.id, isAdmin },
    )
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const reasonRaw = typeof body.reason === "string" ? body.reason.trim() : "";
  if (!CLAIM_REASONS.includes(reasonRaw as ClaimReason)) {
    return NextResponse.json(
      { error: "Reason must be missing or mislabeled" },
      { status: 400 },
    );
  }
  const reason = reasonRaw as ClaimReason;
  const contactName =
    (typeof body.contactName === "string" ? body.contactName : "")
      .trim()
      .slice(0, 200) || user.displayName;
  const contactEmail =
    (typeof body.contactEmail === "string" ? body.contactEmail : "")
      .trim()
      .slice(0, 255) || user.email;
  if (!contactName || !contactEmail.includes("@")) {
    return NextResponse.json(
      { error: "Contact name and email required" },
      { status: 400 },
    );
  }

  const proposedBlobberIdRaw =
    typeof body.proposedBlobberId === "string"
      ? body.proposedBlobberId.trim()
      : "";
  const proposedBlobberDisplayName = normalizeBlobberName(
    typeof body.proposedBlobberDisplayName === "string"
      ? body.proposedBlobberDisplayName
      : "",
  );
  let proposedBlobberId: bigint | null = null;
  if (proposedBlobberIdRaw) {
    const found = await prisma.blobber.findUnique({
      where: { id: BigInt(proposedBlobberIdRaw) },
    });
    if (!found) {
      return NextResponse.json({ error: "Blobber not found" }, { status: 400 });
    }
    proposedBlobberId = found.id;
  } else if (!proposedBlobberDisplayName) {
    return NextResponse.json(
      { error: "Select or name a Blobber for the claim" },
      { status: 400 },
    );
  }

  const proposedSourceUrl = (
    typeof body.proposedSourceUrl === "string" ? body.proposedSourceUrl : ""
  )
    .trim()
    .slice(0, 2048);
  if (proposedSourceUrl && !isHttpUrl(proposedSourceUrl)) {
    return NextResponse.json(
      { error: "Proposed source link must be an http(s) URL" },
      { status: 400 },
    );
  }

  const message =
    (typeof body.message === "string" ? body.message : "").trim().slice(0, 4000) ||
    null;

  const wherePending =
    kind === "poster"
      ? { posterId: row.id }
      : kind === "clip"
        ? { clipId: row.id }
        : { postId: row.id };
  const existing = await prisma.attributionClaim.findFirst({
    where: {
      ...wherePending,
      claimantId: user.id,
      status: CLAIM_STATUS.pending,
    },
  });
  if (existing) {
    return NextResponse.json(
      { error: "You already have a pending claim on this item" },
      { status: 409 },
    );
  }

  const claim = await prisma.attributionClaim.create({
    data: {
      ...(kind === "poster"
        ? { posterId: row.id }
        : kind === "clip"
          ? { clipId: row.id }
          : { postId: row.id }),
      claimantId: user.id,
      reason,
      contactName,
      contactEmail,
      message,
      proposedBlobberId,
      proposedBlobberDisplayName: proposedBlobberId
        ? null
        : proposedBlobberDisplayName,
      proposedSourceUrl: proposedSourceUrl || null,
      status: CLAIM_STATUS.pending,
    },
  });

  await recordModerationEvent({
    subjectType: MODERATION_SUBJECT.attributionClaim,
    subjectId: claim.id,
    subjectTitle: `${row.title} · ${reason}`,
    action: MODERATION_ACTION.claimSubmitted,
    actorId: user.id,
    note: message,
  });

  return NextResponse.json({ ok: true, id: claim.id.toString() });
}
