import { NextResponse } from "next/server";
import {
  getDeepLinkConfig,
  upsertDeepLinkConfig,
} from "@/lib/app-version/deep-links";
import { canManageAdmins } from "@/lib/capabilities";
import { sessionUser } from "@/lib/session-user";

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
  return NextResponse.json(await getDeepLinkConfig());
}

export async function PUT(request: Request) {
  const user = await requireSuperadmin();
  if (!user) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const body = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  if (!body) {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const result = await upsertDeepLinkConfig(body, user.id);
  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }
  return NextResponse.json(result);
}
