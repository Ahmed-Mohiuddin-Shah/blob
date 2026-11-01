import { NextResponse } from "next/server";
import { canManageAdmins } from "@/lib/capabilities";
import { prismaAppVersionRepo } from "@/lib/app-version/prisma-repo";
import { sessionUser } from "@/lib/session-user";
import {
  handleDeleteGroup,
  handleUpdateGroup,
} from "@/modules/app-version";

async function requireSuperadmin() {
  const user = await sessionUser();
  if (
    !user ||
    !canManageAdmins({ role: user.role, accountStatus: user.accountStatus })
  ) {
    return null;
  }
  return user;
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!(await requireSuperadmin())) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const { id } = await context.params;
  const body = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  if (!body) {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const result = await handleUpdateGroup(prismaAppVersionRepo, id, body);
  return NextResponse.json(result.body, { status: result.status });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!(await requireSuperadmin())) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const { id } = await context.params;
  const result = await handleDeleteGroup(prismaAppVersionRepo, id);
  return NextResponse.json(result.body, { status: result.status });
}
