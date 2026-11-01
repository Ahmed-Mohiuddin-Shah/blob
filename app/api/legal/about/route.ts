import { NextResponse } from "next/server";
import { aboutApp } from "@/lib/legal/content";

/** Flutter / non-web about copy (public). */
export async function GET() {
  return NextResponse.json(aboutApp, {
    headers: { "Cache-Control": "public, max-age=3600" },
  });
}
