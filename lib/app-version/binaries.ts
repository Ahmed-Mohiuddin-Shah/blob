import { createHash } from "crypto";
import {
  deleteGlassObjectBestEffort,
  getGlass,
  getPublicPrismId,
  glassPublicObjectUrl,
} from "@/lib/glass";
import { prisma } from "@/lib/prisma";
import {
  DEFAULT_APP_GROUP_KEY,
  isValidAppVersion,
  parsePlatform,
  type AppPlatform,
} from "@/modules/app-version";

/** ponytail: single-slot latest binary; raise if Glass/nginx reject larger APKs. */
export const APP_BINARY_MAX_BYTES = 512 * 1024 * 1024;

export function resolveDownloadPlatform(
  raw: string | null,
): AppPlatform | null {
  return parsePlatform(raw);
}

export async function getPublicBinary(platform: AppPlatform): Promise<{
  objectId: string;
  filename: string;
  bytes: number | null;
} | null> {
  const group = await prisma.appGroup.findUnique({
    where: { key: DEFAULT_APP_GROUP_KEY },
  });
  if (!group) return null;
  if (platform === "android") {
    if (!group.androidApkObjectId) return null;
    return {
      objectId: group.androidApkObjectId,
      filename: group.androidApkFilename ?? "blob.apk",
      bytes:
        group.androidApkBytes != null ? Number(group.androidApkBytes) : null,
    };
  }
  if (!group.iosIpaObjectId) return null;
  return {
    objectId: group.iosIpaObjectId,
    filename: group.iosIpaFilename ?? "blob.ipa",
    bytes: group.iosIpaBytes != null ? Number(group.iosIpaBytes) : null,
  };
}

export function publicBinaryRedirectUrl(objectId: string): string {
  return glassPublicObjectUrl(objectId);
}

export async function uploadPublicAppBinary(opts: {
  platform: AppPlatform;
  version: string;
  file: File;
}): Promise<{ latestVersion: string; objectId: string; filename: string }> {
  if (!isValidAppVersion(opts.version)) {
    throw new Error("version must be major.minor.bugfix+build");
  }
  if (opts.file.size <= 0) throw new Error("file required");
  if (opts.file.size > APP_BINARY_MAX_BYTES) {
    throw new Error("File too large (max 512 MiB)");
  }

  const group = await prisma.appGroup.findUnique({
    where: { key: DEFAULT_APP_GROUP_KEY },
  });
  if (!group) throw new Error("Public app group missing");

  const bytes = new Uint8Array(await opts.file.arrayBuffer());
  const checksum = createHash("sha256").update(bytes).digest("hex");
  const ext = opts.platform === "android" ? "apk" : "ipa";
  const rawName = (opts.file.name || `blob.${ext}`).replace(/[^\w.\-]+/g, "_");
  const filename = rawName.toLowerCase().endsWith(`.${ext}`)
    ? rawName.slice(0, 255)
    : `${rawName.slice(0, 250)}.${ext}`;

  const glass = getGlass();
  const prismId = await getPublicPrismId();
  const uploaded = await glass.objects.upload({
    prismId,
    file: bytes,
    title: `blob-app-${opts.platform}-${opts.version}`,
    filename,
    fileExtension: ext,
    checksum,
  });

  const prevObjectId =
    opts.platform === "android"
      ? group.androidApkObjectId
      : group.iosIpaObjectId;

  const now = new Date();
  await prisma.appGroup.update({
    where: { id: group.id },
    data: {
      latestVersion: opts.version,
      ...(opts.platform === "android"
        ? {
            androidApkObjectId: uploaded.object_id,
            androidApkFilename: filename,
            androidApkBytes: BigInt(bytes.length),
            androidApkUploadedAt: now,
          }
        : {
            iosIpaObjectId: uploaded.object_id,
            iosIpaFilename: filename,
            iosIpaBytes: BigInt(bytes.length),
            iosIpaUploadedAt: now,
          }),
    },
  });

  if (prevObjectId && prevObjectId !== uploaded.object_id) {
    await deleteGlassObjectBestEffort(prevObjectId, prismId);
  }

  return {
    latestVersion: opts.version,
    objectId: uploaded.object_id,
    filename,
  };
}
