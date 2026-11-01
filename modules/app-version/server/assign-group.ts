import type { AppVersionRepo } from "./repo";
import { isDefaultGroupKey } from "./ensure-default-group";

/**
 * Move user into exactly one group (overwrites previous).
 * UI should warn; this is the server enforcement.
 */
export async function assignUserToGroupExclusive(
  repo: AppVersionRepo,
  userId: string,
  groupId: string,
): Promise<{ ok: true } | { error: string }> {
  const group = await repo.getGroupById(groupId);
  if (!group) return { error: "Group not found" };
  await repo.assignUserToGroup(userId, groupId);
  return { ok: true };
}

export async function deleteGroupOrError(
  repo: AppVersionRepo,
  groupId: string,
): Promise<{ ok: true } | { error: string }> {
  const group = await repo.getGroupById(groupId);
  if (!group) return { error: "Group not found" };
  if (isDefaultGroupKey(group.key)) {
    return { error: "Cannot delete the public group" };
  }
  await repo.deleteGroup(groupId);
  return { ok: true };
}
