import { validatePolicyVersions } from "../policy";
import { isValidAppVersion } from "../semver";
import {
  assignUserToGroupExclusive,
  deleteGroupOrError,
} from "../server/assign-group";
import type { AppVersionRepo } from "../server/repo";
import { DEFAULT_APP_GROUP_KEY } from "../types";

function slugKey(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
}

export async function handleListGroups(repo: AppVersionRepo) {
  await repo.ensureDefaultGroup();
  const items = await repo.listGroups();
  return { status: 200, body: { items } };
}

export async function handleCreateGroup(
  repo: AppVersionRepo,
  body: Record<string, unknown>,
) {
  const key = slugKey(String(body.key ?? ""));
  const name = String(body.name ?? "").trim().slice(0, 100);
  const minVersion = String(body.minVersion ?? "").trim();
  const latestVersion = String(body.latestVersion ?? "").trim();
  if (!key || key === DEFAULT_APP_GROUP_KEY) {
    return {
      status: 400,
      body: { error: "key required and cannot be 'public'" },
    };
  }
  if (!name) return { status: 400, body: { error: "name required" } };
  const verr = validatePolicyVersions(minVersion, latestVersion);
  if (verr) return { status: 400, body: { error: verr } };

  try {
    const item = await repo.createGroup({
      key,
      name,
      minVersion,
      latestVersion,
      androidStoreUrl: optUrl(body.androidStoreUrl),
      iosStoreUrl: optUrl(body.iosStoreUrl),
      heading: optMsg(body.heading),
      message: optMsg(body.message),
      githubUrl: optUrl(body.githubUrl),
    });
    return { status: 201, body: { item } };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Create failed";
    return { status: 400, body: { error: msg } };
  }
}

export async function handleUpdateGroup(
  repo: AppVersionRepo,
  id: string,
  body: Record<string, unknown>,
) {
  const existing = await repo.getGroupById(id);
  if (!existing) return { status: 404, body: { error: "Not found" } };

  const minVersion =
    body.minVersion !== undefined
      ? String(body.minVersion).trim()
      : existing.minVersion;
  const latestVersion =
    body.latestVersion !== undefined
      ? String(body.latestVersion).trim()
      : existing.latestVersion;
  if (!isValidAppVersion(minVersion) || !isValidAppVersion(latestVersion)) {
    return { status: 400, body: { error: "Invalid version string" } };
  }
  const verr = validatePolicyVersions(minVersion, latestVersion);
  if (verr) return { status: 400, body: { error: verr } };

  const name =
    body.name !== undefined
      ? String(body.name).trim().slice(0, 100)
      : undefined;
  if (name !== undefined && !name) {
    return { status: 400, body: { error: "name required" } };
  }

  const item = await repo.updateGroup(id, {
    ...(name !== undefined ? { name } : {}),
    minVersion,
    latestVersion,
    ...(body.androidStoreUrl !== undefined
      ? { androidStoreUrl: optUrl(body.androidStoreUrl) }
      : {}),
    ...(body.iosStoreUrl !== undefined
      ? { iosStoreUrl: optUrl(body.iosStoreUrl) }
      : {}),
    ...(body.heading !== undefined ? { heading: optMsg(body.heading) } : {}),
    ...(body.message !== undefined ? { message: optMsg(body.message) } : {}),
    ...(body.githubUrl !== undefined
      ? { githubUrl: optUrl(body.githubUrl) }
      : {}),
  });
  return { status: 200, body: { item } };
}

export async function handleDeleteGroup(repo: AppVersionRepo, id: string) {
  const result = await deleteGroupOrError(repo, id);
  if ("error" in result) {
    return {
      status: result.error.includes("public") ? 400 : 404,
      body: { error: result.error },
    };
  }
  return { status: 200, body: { ok: true } };
}

export async function handleAssignMember(
  repo: AppVersionRepo,
  userId: string,
  body: Record<string, unknown>,
) {
  const groupId = String(body.groupId ?? "").trim();
  if (!groupId) return { status: 400, body: { error: "groupId required" } };
  const result = await assignUserToGroupExclusive(repo, userId, groupId);
  if ("error" in result) {
    return { status: 404, body: { error: result.error } };
  }
  return { status: 200, body: { ok: true } };
}

function optUrl(raw: unknown): string | null {
  if (raw == null || raw === "") return null;
  const s = String(raw).trim();
  return s.slice(0, 2048) || null;
}

function optMsg(raw: unknown): string | null {
  if (raw == null || raw === "") return null;
  return String(raw).trim().slice(0, 2000) || null;
}
