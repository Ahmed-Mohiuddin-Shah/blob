import { NextResponse } from "next/server";
import { privacyApp } from "@/lib/legal/content";

/** Flutter / non-web privacy policy (public). */
export async function GET() {
  return NextResponse.json(privacyApp, {
    headers: { "Cache-Control": "public, max-age=3600" },
  });
}
