import { NextResponse } from "next/server";
import {
  buildAssetLinksJson,
  getDeepLinkConfig,
} from "@/lib/app-version/deep-links";

export async function GET() {
  const cfg = await getDeepLinkConfig();
  const body = buildAssetLinksJson(cfg);
  if (!body) {
    return new NextResponse("[]", {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });
  }
  return NextResponse.json(body, {
    headers: {
      "Cache-Control": "public, max-age=300",
    },
  });
}
