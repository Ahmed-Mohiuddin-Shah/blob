import { NextResponse } from "next/server";
import {
  getPublicBinary,
  publicBinaryRedirectUrl,
  resolveDownloadPlatform,
} from "@/lib/app-version/binaries";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const platform = resolveDownloadPlatform(url.searchParams.get("platform"));
  if (!platform) {
    return NextResponse.json(
      { error: "platform must be android or ios" },
      { status: 400 },
    );
  }

  const binary = await getPublicBinary(platform);
  if (!binary) {
    return NextResponse.json({ error: "No binary uploaded" }, { status: 404 });
  }

  const redirect = NextResponse.redirect(
    publicBinaryRedirectUrl(binary.objectId),
    302,
  );
  redirect.headers.set(
    "Content-Disposition",
    `attachment; filename="${binary.filename.replace(/"/g, "")}"`,
  );
  return redirect;
}
