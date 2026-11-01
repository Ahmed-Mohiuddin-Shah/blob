import { DEFAULT_APP_GROUP_KEY, type AppGroupPolicy } from "../types";
import type { AppVersionRepo } from "./repo";

/** Idempotent: returns the public cohort (creates if missing). */
export async function ensureDefaultGroup(
  repo: AppVersionRepo,
): Promise<AppGroupPolicy> {
  return repo.ensureDefaultGroup();
}

export function isDefaultGroupKey(key: string): boolean {
  return key === DEFAULT_APP_GROUP_KEY;
}
