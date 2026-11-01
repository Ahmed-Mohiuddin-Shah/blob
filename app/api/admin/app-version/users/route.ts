import { NextResponse } from "next/server";
import { canManageAdmins } from "@/lib/capabilities";
import { prismaAppVersionRepo } from "@/lib/app-version/prisma-repo";
import { sessionUser } from "@/lib/session-user";

/** Superadmin user search for cohort assignment CMS. */
export async function GET(request: Request) {
  const user = await sessionUser();
  if (
    !user ||
    !canManageAdmins({ role: user.role, accountStatus: user.accountStatus })
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const q = new URL(request.url).searchParams.get("q") ?? "";
  const items = await prismaAppVersionRepo.searchUsers(q);
  return NextResponse.json({ items });
}
