import type { JWTPayload } from "jose";
import { upsertUserFromClaims } from "@/lib/zitadel-signup";

/** Sign-ups under way, by Zitadel id. A new app user sends several requests at once. */
const running = new Map<string, Promise<boolean>>();

/**
 * Create the BLOB account of someone who signed in through the app first.
 * The website does this in its login callback, which app logins never reach.
 * `payload` must come from a verified access token. False when it can't be done.
 */
export function createAccountFromToken(
  token: string,
  payload: JWTPayload,
): Promise<boolean> {
  const sub = payload.sub;
  if (!sub) return Promise.resolve(false);
  const already = running.get(sub);
  if (already) return already;
  const signup = create(token, payload, sub).finally(() => running.delete(sub));
  running.set(sub, signup);
  return signup;
}

async function create(
  token: string,
  payload: JWTPayload,
  sub: string,
): Promise<boolean> {
  try {
    // The access token has no name or email.
    const domain = process.env.ZITADEL_DOMAIN!.replace(/\/$/, "");
    const res = await fetch(`${domain}/oidc/v1/userinfo`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`userinfo answered ${res.status}`);
    const info = (await res.json()) as Record<string, unknown>;
    if (info.sub !== sub) throw new Error("userinfo is for another user");
    if (!info.email) throw new Error("the login has no email address");
    await upsertUserFromClaims({ ...payload, ...info });
    return true;
  } catch (err) {
    // Another server instance, or the website, was a moment earlier.
    if ((err as { code?: string }).code === "P2002") return true;
    console.error("App sign-up failed:", err);
    return false;
  }
}
