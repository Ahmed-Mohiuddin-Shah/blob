import { NextResponse } from "next/server";
import { canManageAdmins } from "@/lib/capabilities";
import { prismaAppVersionRepo } from "@/lib/app-version/prisma-repo";
import { sessionUser } from "@/lib/session-user";
import {
  handleCreateGroup,
  handleListGroups,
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

export async function GET() {
  if (!(await requireSuperadmin())) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const result = await handleListGroups(prismaAppVersionRepo);
  return NextResponse.json(result.body, { status: result.status });
}

export async function POST(request: Request) {
  if (!(await requireSuperadmin())) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const body = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  if (!body) {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const result = await handleCreateGroup(prismaAppVersionRepo, body);
  return NextResponse.json(result.body, { status: result.status });
}
