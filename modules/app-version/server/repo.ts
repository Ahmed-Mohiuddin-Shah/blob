import type { AppGroupPolicy } from "../types";

export type AppGroupWriteFields = {
  name?: string;
  minVersion?: string;
  latestVersion?: string;
  androidStoreUrl?: string | null;
  iosStoreUrl?: string | null;
  heading?: string | null;
  message?: string | null;
  githubUrl?: string | null;
  iconObjectId?: string | null;
  backgroundObjectId?: string | null;
};

/** Host implements this (Prisma, Drizzle, …). */
export type AppVersionRepo = {
  ensureDefaultGroup: () => Promise<AppGroupPolicy>;
  getGroupByKey: (key: string) => Promise<AppGroupPolicy | null>;
  getGroupById: (id: string) => Promise<AppGroupPolicy | null>;
  listGroups: () => Promise<AppGroupPolicy[]>;
  createGroup: (input: {
    key: string;
    name: string;
    minVersion: string;
    latestVersion: string;
    androidStoreUrl?: string | null;
    iosStoreUrl?: string | null;
    heading?: string | null;
    message?: string | null;
    githubUrl?: string | null;
  }) => Promise<AppGroupPolicy>;
  updateGroup: (
    id: string,
    input: AppGroupWriteFields,
  ) => Promise<AppGroupPolicy>;
  /** Reassigns members to public, then deletes. Fails if key is public. */
  deleteGroup: (id: string) => Promise<void>;
  getUserGroupId: (userId: string) => Promise<string | null>;
  /** Exclusive: overwrites any previous group. */
  assignUserToGroup: (userId: string, groupId: string) => Promise<void>;
  listUsersInGroup: (
    groupId: string,
  ) => Promise<{ id: string; username: string; displayName: string }[]>;
  searchUsers: (
    q: string,
  ) => Promise<
    {
      id: string;
      username: string;
      displayName: string;
      groupId: string;
      groupKey: string;
      groupName: string;
    }[]
  >;
};
