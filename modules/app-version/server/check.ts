import { runVersionCheck } from "../policy";
import { isValidAppVersion } from "../semver";
import {
  APP_PLATFORMS,
  DEFAULT_APP_GROUP_KEY,
  type AppPlatform,
  type VersionCheckResult,
} from "../types";
import type { AppVersionRepo } from "./repo";

export function parsePlatform(raw: string | null): AppPlatform | null {
  const p = (raw ?? "").trim().toLowerCase();
  return (APP_PLATFORMS as readonly string[]).includes(p)
    ? (p as AppPlatform)
    : null;
}

/**
 * Resolve policy for optional signed-in user, then gate client version.
 */
export async function checkAppVersion(
  repo: AppVersionRepo,
  opts: {
    platform: AppPlatform;
    version: string;
    /** Local user id when Bearer/session resolved; else anonymous → public. */
    userId?: string | null;
  },
): Promise<VersionCheckResult | { error: string; status?: number }> {
  if (!isValidAppVersion(opts.version)) {
    return { error: "version must be major.minor.bugfix+build", status: 400 };
  }

  await repo.ensureDefaultGroup();

  let policy = await repo.getGroupByKey(DEFAULT_APP_GROUP_KEY);
  if (!policy) {
    return { error: "Public app group missing", status: 500 };
  }

  if (opts.userId) {
    const gid = await repo.getUserGroupId(opts.userId);
    if (gid) {
      const userGroup = await repo.getGroupById(gid);
      if (userGroup) policy = userGroup;
    }
  }

  const result = runVersionCheck({
    clientVersion: opts.version,
    platform: opts.platform,
    policy,
  });
  if ("error" in result) return { error: result.error, status: 400 };
  return result;
}
