import { NextResponse } from "next/server";
import { prismaAppVersionRepo } from "@/lib/app-version/prisma-repo";
import { sessionUser } from "@/lib/session-user";
import { handleAppVersionCheck } from "@/modules/app-version";

export async function GET(request: Request) {
  const user = await sessionUser();
  const result = await handleAppVersionCheck({
    repo: prismaAppVersionRepo,
    url: new URL(request.url),
    userId: user ? String(user.id) : null,
  });
  return NextResponse.json(result.body, { status: result.status });
}
