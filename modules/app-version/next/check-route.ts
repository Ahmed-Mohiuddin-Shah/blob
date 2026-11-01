import { checkAppVersion, parsePlatform } from "../server/check";
import type { AppVersionRepo } from "../server/repo";

/** Shared GET /api/app-version/check logic. Host supplies repo + optional userId. */
export async function handleAppVersionCheck(opts: {
  repo: AppVersionRepo;
  url: URL;
  userId?: string | null;
}): Promise<{ status: number; body: unknown }> {
  const platform = parsePlatform(opts.url.searchParams.get("platform"));
  if (!platform) {
    return {
      status: 400,
      body: { error: "platform must be android or ios" },
    };
  }
  const version = (opts.url.searchParams.get("version") ?? "").trim();
  if (!version) {
    return { status: 400, body: { error: "version required" } };
  }

  const result = await checkAppVersion(opts.repo, {
    platform,
    version,
    userId: opts.userId,
  });
  if ("error" in result) {
    return { status: result.status ?? 400, body: { error: result.error } };
  }
  return { status: 200, body: result };
}
