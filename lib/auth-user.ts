import { cache } from "react";
import type { User } from "@prisma/client";
import { verifyAccessToken } from "@/lib/zitadel-jwt";
import { COOKIE_AT, readCookie } from "@/lib/token-cookies";
import { bearerFromRequest } from "@/lib/jobs/auth";

type AccessToken = { token: string | null; bearer: boolean };

async function resolveAccessToken(request?: Request): Promise<AccessToken> {
  if (request) {
    const bearer = bearerFromRequest(request);
    if (bearer) return { token: bearer, bearer: true };
    return {
      token: readCookie(request.headers.get("cookie"), COOKIE_AT),
      bearer: false,
    };
  }

  const { headers } = await import("next/headers");
  const h = await headers();
  const auth = h.get("authorization");
  if (auth?.startsWith("Bearer ")) {
    const t = auth.slice(7).trim();
    if (t) return { token: t, bearer: true };
  }
  return { token: readCookie(h.get("cookie"), COOKIE_AT), bearer: false };
}

async function findUser(zitadelId: string): Promise<User | null> {
  const { prisma } = await import("@/lib/prisma");
  return prisma.user.findUnique({ where: { zitadelId } });
}

/** One JWT verify + user lookup per access token per request (layout + page share). */
const userFromAccessToken = cache(async (
  token: string,
  bearer: boolean,
): Promise<User | null> => {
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

  const user = await findUser(sub);
  // Only app logins: the website's callback has already made the account.
  if (user || !bearer) return user;
  const { createAccountFromToken } = await import("@/lib/app-signup");
  return (await createAccountFromToken(token, payload)) ? findUser(sub) : null;
});

/**
 * Resolve the local user from a Zitadel access token.
 * Token source: Authorization Bearer, else blob_at cookie.
 * A first Bearer request from someone new creates their account.
 */
export async function authUser(request?: Request): Promise<User | null> {
  const { token, bearer } = await resolveAccessToken(request);
  if (!token) return null;
  return userFromAccessToken(token, bearer);
}
