import { cache } from "react";
import type { User } from "@prisma/client";
import { verifyAccessToken } from "@/lib/zitadel-jwt";
import { COOKIE_AT, readCookie } from "@/lib/token-cookies";
import { bearerFromRequest } from "@/lib/jobs/auth";

async function resolveAccessToken(request?: Request): Promise<string | null> {
  if (request) {
    const bearer = bearerFromRequest(request);
    if (bearer) return bearer;
    return readCookie(request.headers.get("cookie"), COOKIE_AT);
  }

  const { headers } = await import("next/headers");
  const h = await headers();
  const auth = h.get("authorization");
  if (auth?.startsWith("Bearer ")) {
    const t = auth.slice(7).trim();
    if (t) return t;
  }
  return readCookie(h.get("cookie"), COOKIE_AT);
}

/** One JWT verify + user lookup per access token per request (layout + page share). */
const userFromAccessToken = cache(async (token: string): Promise<User | null> => {
  // Worker keys are not Zitadel JWTs
  if (token.startsWith("blob_wk_")) return null;

  let payload;
  try {
    payload = await verifyAccessToken(token);
  } catch {
    return null;
  }

  const sub = payload.sub;
  if (!sub) return null;

  const { prisma } = await import("@/lib/prisma");
  return prisma.user.findUnique({ where: { zitadelId: sub } });
});

/**
 * Resolve the local user from a Zitadel access token.
 * Token source: Authorization Bearer, else blob_at cookie.
 */
export async function authUser(request?: Request): Promise<User | null> {
  const token = await resolveAccessToken(request);
  if (!token) return null;
  return userFromAccessToken(token);
}
