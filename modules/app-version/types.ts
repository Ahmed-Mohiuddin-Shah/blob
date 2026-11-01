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

/** Current uploaded binary slot (public group only in BLOB). */
export type AppBinarySlot = {
  objectId: string;
  filename: string | null;
  bytes: number | null;
  uploadedAt: string | null;
};

export type AppGroupPolicy = {
  id: string;
  key: string;
  name: string;
  minVersion: string;
  latestVersion: string;
  androidStoreUrl: string | null;
  iosStoreUrl: string | null;
  heading: string | null;
  message: string | null;
  githubUrl: string | null;
  iconObjectId: string | null;
  backgroundObjectId: string | null;
  /** Host-resolved public URL when object id set. */
  iconUrl: string | null;
  backgroundUrl: string | null;
  androidApk: AppBinarySlot | null;
  iosIpa: AppBinarySlot | null;
};

export type VersionCheckResult = {
  status: GateStatus;
  clientVersion: string;
  minVersion: string;
  latestVersion: string;
  groupKey: string;
  groupName: string;
  heading: string | null;
  message: string | null;
  storeUrl: string | null;
  githubUrl: string | null;
  iconUrl: string | null;
  backgroundUrl: string | null;
};

export const DEFAULT_APP_GROUP_KEY = "public";

export const APP_PLATFORMS = ["android", "ios"] as const;
