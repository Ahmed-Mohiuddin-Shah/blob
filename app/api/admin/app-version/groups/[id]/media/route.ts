import { NextResponse } from "next/server";
import { prismaAppVersionRepo } from "@/lib/app-version/prisma-repo";
import { uploadGateMedia } from "@/lib/app-version/gate-media";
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

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!(await requireSuperadmin())) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const { id } = await context.params;

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Expected multipart form" }, { status: 400 });
  }

  const kindRaw = String(form.get("kind") ?? "").trim();
  if (kindRaw !== "icon" && kindRaw !== "background") {
    return NextResponse.json(
      { error: "kind must be icon or background" },
      { status: 400 },
    );
  }
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "file required" }, { status: 400 });
  }

  try {
    await uploadGateMedia({ groupId: id, kind: kindRaw, file });
    const item = await prismaAppVersionRepo.getGroupById(id);
    return NextResponse.json({ ok: true, item });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Upload failed";
    const status = msg === "Group not found" ? 404 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
