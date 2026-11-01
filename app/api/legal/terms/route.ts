import { NextResponse } from "next/server";
import { termsApp } from "@/lib/legal/content";

/** Flutter / non-web terms of use (public). */
export async function GET() {
  return NextResponse.json(termsApp, {
    headers: { "Cache-Control": "public, max-age=3600" },
  });
}
