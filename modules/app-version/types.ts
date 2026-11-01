/** Portable app-version types. No host framework imports. */

export type AppPlatform = "android" | "ios";

export type GateStatus = "ok" | "suggest_update" | "force_update";

/** Parsed `major.minor.bugfix+build`. */
export type AppVersionParts = {
  major: number;
  minor: number;
  bugfix: number;
  build: number;
};

export type AppGroupPolicy = {
  id: string;
  key: string;
  name: string;
  minVersion: string;
  latestVersion: string;
  androidStoreUrl: string | null;
  iosStoreUrl: string | null;
  message: string | null;
};

export type VersionCheckResult = {
  status: GateStatus;
  clientVersion: string;
  minVersion: string;
  latestVersion: string;
  groupKey: string;
  groupName: string;
  message: string | null;
  storeUrl: string | null;
};

export const DEFAULT_APP_GROUP_KEY = "public";

export const APP_PLATFORMS = ["android", "ios"] as const;
