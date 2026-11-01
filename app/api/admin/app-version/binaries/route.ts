import { NextResponse } from "next/server";
import { uploadPublicAppBinary } from "@/lib/app-version/binaries";
import { canManageAdmins } from "@/lib/capabilities";
import { sessionUser } from "@/lib/session-user";
import { parsePlatform } from "@/modules/app-version";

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

export async function POST(request: Request) {
  if (!(await requireSuperadmin())) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Expected multipart form" }, { status: 400 });
  }

  const platform = parsePlatform(String(form.get("platform") ?? ""));
  if (!platform) {
    return NextResponse.json(
      { error: "platform must be android or ios" },
      { status: 400 },
    );
  }
  const version = String(form.get("version") ?? "").trim();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "file required" }, { status: 400 });
  }

  try {
    const result = await uploadPublicAppBinary({ platform, version, file });
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Upload failed";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
