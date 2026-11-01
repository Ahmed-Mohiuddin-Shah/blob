import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sessionUser } from "@/lib/session-user";

function slugifyUsername(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 50);
}

export async function GET() {
  const user = await sessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const row = await prisma.user.findUnique({
    where: { id: user.id },
    select: {
      id: true,
      username: true,
      displayName: true,
      email: true,
      role: true,
      accountStatus: true,
      appGroup: { select: { key: true, name: true } },
    },
  });
  if (!row) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return NextResponse.json({
    id: String(row.id),
    username: row.username,
    displayName: row.displayName,
    email: row.email,
    role: row.role,
    accountStatus: row.accountStatus,
    appGroup: {
      key: row.appGroup.key,
      name: row.appGroup.name,
    },
  });
}

/** Local username only — display name / email stay on Zitadel sync. */
export async function PATCH(request: Request) {
  const user = await sessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as {
    username?: unknown;
  } | null;
  if (!body || typeof body.username !== "string") {
    return NextResponse.json({ error: "username required" }, { status: 400 });
  }

  const username = slugifyUsername(body.username);
  if (!username || username.length < 2) {
    return NextResponse.json(
      { error: "Username must be URL-safe (letters, numbers, _)" },
      { status: 400 },
    );
  }

  const taken = await prisma.user.findFirst({
    where: { username, NOT: { id: user.id } },
    select: { id: true },
  });
  if (taken) {
    return NextResponse.json(
      { error: "Username already taken" },
      { status: 409 },
    );
  }

  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { username },
    select: {
      id: true,
      username: true,
      displayName: true,
      email: true,
      role: true,
      accountStatus: true,
      appGroup: { select: { key: true, name: true } },
    },
  });

  return NextResponse.json({
    id: String(updated.id),
    username: updated.username,
    displayName: updated.displayName,
    email: updated.email,
    role: updated.role,
    accountStatus: updated.accountStatus,
    appGroup: {
      key: updated.appGroup.key,
      name: updated.appGroup.name,
    },
  });
}
