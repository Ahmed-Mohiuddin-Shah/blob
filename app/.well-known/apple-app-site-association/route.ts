import { NextResponse } from "next/server";
import { buildAasaJson, getDeepLinkConfig } from "@/lib/app-version/deep-links";

export async function GET() {
  const cfg = await getDeepLinkConfig();
  const body = buildAasaJson(cfg);
  if (!body) {
    return new NextResponse("{}", {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });
  }
  return NextResponse.json(body, {
    headers: {
      // Apple requires application/json (no charset quirks)
      "Content-Type": "application/json",
      "Cache-Control": "public, max-age=300",
    },
  });
}
