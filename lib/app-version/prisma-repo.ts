import { glassPublicObjectUrl } from "@/lib/glass";
import { prisma } from "@/lib/prisma";
import {
  DEFAULT_APP_GROUP_KEY,
  type AppBinarySlot,
  type AppGroupPolicy,
  type AppVersionRepo,
} from "@/modules/app-version";

type AppGroupRow = {
  id: bigint;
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
  androidApkObjectId: string | null;
  androidApkFilename: string | null;
  androidApkBytes: bigint | null;
  androidApkUploadedAt: Date | null;
  iosIpaObjectId: string | null;
  iosIpaFilename: string | null;
  iosIpaBytes: bigint | null;
  iosIpaUploadedAt: Date | null;
};

function publicUrl(objectId: string | null): string | null {
  if (!objectId) return null;
  try {
    return glassPublicObjectUrl(objectId);
  } catch {
    return null;
  }
}

function binarySlot(
  objectId: string | null,
  filename: string | null,
  bytes: bigint | null,
  uploadedAt: Date | null,
): AppBinarySlot | null {
  if (!objectId) return null;
  return {
    objectId,
    filename,
    bytes: bytes != null ? Number(bytes) : null,
    uploadedAt: uploadedAt?.toISOString() ?? null,
  };
}

function mapGroup(row: AppGroupRow): AppGroupPolicy {
  return {
    id: String(row.id),
    key: row.key,
    name: row.name,
    minVersion: row.minVersion,
    latestVersion: row.latestVersion,
    androidStoreUrl: row.androidStoreUrl,
    iosStoreUrl: row.iosStoreUrl,
    heading: row.heading,
    message: row.message,
    githubUrl: row.githubUrl,
    iconObjectId: row.iconObjectId,
    backgroundObjectId: row.backgroundObjectId,
    iconUrl: publicUrl(row.iconObjectId),
    backgroundUrl: publicUrl(row.backgroundObjectId),
    androidApk: binarySlot(
      row.androidApkObjectId,
      row.androidApkFilename,
      row.androidApkBytes,
      row.androidApkUploadedAt,
    ),
    iosIpa: binarySlot(
      row.iosIpaObjectId,
      row.iosIpaFilename,
      row.iosIpaBytes,
      row.iosIpaUploadedAt,
    ),
  };
}

export const prismaAppVersionRepo: AppVersionRepo = {
  async ensureDefaultGroup() {
    const existing = await prisma.appGroup.findUnique({
      where: { key: DEFAULT_APP_GROUP_KEY },
    });
    if (existing) return mapGroup(existing);
    const created = await prisma.appGroup.create({
      data: {
        key: DEFAULT_APP_GROUP_KEY,
        name: "Public",
        minVersion: "0.0.0+0",
        latestVersion: "0.0.0+0",
      },
    });
    return mapGroup(created);
  },

  async getGroupByKey(key) {
    const row = await prisma.appGroup.findUnique({ where: { key } });
    return row ? mapGroup(row) : null;
  },

  async getGroupById(id) {
    const row = await prisma.appGroup.findUnique({ where: { id: BigInt(id) } });
    return row ? mapGroup(row) : null;
  },

  async listGroups() {
    const rows = await prisma.appGroup.findMany({ orderBy: { id: "asc" } });
    return rows.map(mapGroup);
  },

  async createGroup(input) {
    const row = await prisma.appGroup.create({
      data: {
        key: input.key,
        name: input.name,
        minVersion: input.minVersion,
        latestVersion: input.latestVersion,
        androidStoreUrl: input.androidStoreUrl ?? null,
        iosStoreUrl: input.iosStoreUrl ?? null,
        heading: input.heading ?? null,
        message: input.message ?? null,
        githubUrl: input.githubUrl ?? null,
      },
    });
    return mapGroup(row);
  },

  async updateGroup(id, input) {
    const row = await prisma.appGroup.update({
      where: { id: BigInt(id) },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.minVersion !== undefined
          ? { minVersion: input.minVersion }
          : {}),
        ...(input.latestVersion !== undefined
          ? { latestVersion: input.latestVersion }
          : {}),
        ...(input.androidStoreUrl !== undefined
          ? { androidStoreUrl: input.androidStoreUrl }
          : {}),
        ...(input.iosStoreUrl !== undefined
          ? { iosStoreUrl: input.iosStoreUrl }
          : {}),
        ...(input.heading !== undefined ? { heading: input.heading } : {}),
        ...(input.message !== undefined ? { message: input.message } : {}),
        ...(input.githubUrl !== undefined ? { githubUrl: input.githubUrl } : {}),
        ...(input.iconObjectId !== undefined
          ? { iconObjectId: input.iconObjectId }
          : {}),
        ...(input.backgroundObjectId !== undefined
          ? { backgroundObjectId: input.backgroundObjectId }
          : {}),
      },
    });
    return mapGroup(row);
  },

  async deleteGroup(id) {
    const publicGroup = await this.ensureDefaultGroup();
    await prisma.$transaction(async (tx) => {
      await tx.user.updateMany({
        where: { appGroupId: BigInt(id) },
        data: { appGroupId: BigInt(publicGroup.id) },
      });
      await tx.appGroup.delete({ where: { id: BigInt(id) } });
    });
  },

  async getUserGroupId(userId) {
    const row = await prisma.user.findUnique({
      where: { id: BigInt(userId) },
      select: { appGroupId: true },
    });
    return row ? String(row.appGroupId) : null;
  },

  async assignUserToGroup(userId, groupId) {
    await prisma.user.update({
      where: { id: BigInt(userId) },
      data: { appGroupId: BigInt(groupId) },
    });
  },

  async listUsersInGroup(groupId) {
    const rows = await prisma.user.findMany({
      where: { appGroupId: BigInt(groupId) },
      select: { id: true, username: true, displayName: true },
      orderBy: { username: "asc" },
      take: 200,
    });
    return rows.map((r) => ({
      id: String(r.id),
      username: r.username,
      displayName: r.displayName,
    }));
  },

  async searchUsers(q) {
    const needle = q.trim().slice(0, 80);
    const rows = await prisma.user.findMany({
      where: needle
        ? {
            OR: [
              { username: { contains: needle, mode: "insensitive" } },
              { displayName: { contains: needle, mode: "insensitive" } },
              { email: { contains: needle, mode: "insensitive" } },
            ],
          }
        : undefined,
      select: {
        id: true,
        username: true,
        displayName: true,
        appGroupId: true,
        appGroup: { select: { key: true, name: true } },
      },
      orderBy: { username: "asc" },
      take: 40,
    });
    return rows.map((r) => ({
      id: String(r.id),
      username: r.username,
      displayName: r.displayName,
      groupId: String(r.appGroupId),
      groupKey: r.appGroup.key,
      groupName: r.appGroup.name,
    }));
  },
};
