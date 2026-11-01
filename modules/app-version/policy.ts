import { compareAppVersions, parseAppVersion } from "./semver";
import type {
  AppGroupPolicy,
  AppPlatform,
  GateStatus,
  VersionCheckResult,
} from "./types";

export function gateStatus(
  client: string,
  minVersion: string,
  latestVersion: string,
): GateStatus | { error: string } {
  const c = parseAppVersion(client);
  const min = parseAppVersion(minVersion);
  const latest = parseAppVersion(latestVersion);
  if (!c) return { error: "Invalid client version" };
  if (!min || !latest) return { error: "Invalid policy versions" };
  if (compareAppVersions(min, latest) > 0) {
    return { error: "minVersion must be ≤ latestVersion" };
  }
  if (compareAppVersions(c, min) < 0) return "force_update";
  if (compareAppVersions(c, latest) < 0) return "suggest_update";
  return "ok";
}

export function storeUrlForPlatform(
  policy: AppGroupPolicy,
  platform: AppPlatform,
): string | null {
  return platform === "android"
    ? policy.androidStoreUrl
    : policy.iosStoreUrl;
}

export function runVersionCheck(opts: {
  clientVersion: string;
  platform: AppPlatform;
  policy: AppGroupPolicy;
}): VersionCheckResult | { error: string } {
  const status = gateStatus(
    opts.clientVersion,
    opts.policy.minVersion,
    opts.policy.latestVersion,
  );
  if (typeof status === "object") return status;

  return {
    status,
    clientVersion: opts.clientVersion.trim(),
    minVersion: opts.policy.minVersion,
    latestVersion: opts.policy.latestVersion,
    groupKey: opts.policy.key,
    groupName: opts.policy.name,
    heading: opts.policy.heading,
    message: opts.policy.message,
    storeUrl: storeUrlForPlatform(opts.policy, opts.platform),
    githubUrl: opts.policy.githubUrl,
    iconUrl: opts.policy.iconUrl,
    backgroundUrl: opts.policy.backgroundUrl,
  };
}

/** Reject CMS writes where min > latest or shapes are invalid. */
export function validatePolicyVersions(
  minVersion: string,
  latestVersion: string,
): string | null {
  if (!parseAppVersion(minVersion)) return "Invalid minVersion";
  if (!parseAppVersion(latestVersion)) return "Invalid latestVersion";
  const g = gateStatus(minVersion, minVersion, latestVersion);
  if (typeof g === "object") return g.error;
  return null;
}
