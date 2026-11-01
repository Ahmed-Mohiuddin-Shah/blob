import { createHash } from "crypto";
import {
  deleteGlassObjectBestEffort,
  getGlass,
  getPublicPrismId,
} from "@/lib/glass";
import { prisma } from "@/lib/prisma";

export type GateMediaKind = "icon" | "background";

const ALLOWED = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);
const MAX_BYTES = 8 * 1024 * 1024;

export async function uploadGateMedia(opts: {
  groupId: string;
  kind: GateMediaKind;
  file: File;
}): Promise<{ objectId: string }> {
  if (opts.file.size <= 0) throw new Error("file required");
  if (opts.file.size > MAX_BYTES) throw new Error("File too large (max 8 MiB)");
  const mime = (opts.file.type || "").toLowerCase();
  if (!ALLOWED.has(mime) && mime !== "application/octet-stream") {
    throw new Error("Use PNG, JPEG, WebP, or GIF");
  }

  const group = await prisma.appGroup.findUnique({
    where: { id: BigInt(opts.groupId) },
  });
  if (!group) throw new Error("Group not found");

  const bytes = new Uint8Array(await opts.file.arrayBuffer());
  const checksum = createHash("sha256").update(bytes).digest("hex");
  const ext =
    mime === "image/png"
      ? "png"
      : mime === "image/webp"
        ? "webp"
        : mime === "image/gif"
          ? "gif"
          : "jpg";
  const filename = `${opts.kind}.${ext}`;

  const glass = getGlass();
  const prismId = await getPublicPrismId();
  const uploaded = await glass.objects.upload({
    prismId,
    file: bytes,
    title: `app-gate-${opts.kind}-${group.key}`,
    filename,
    fileExtension: ext,
    checksum,
  });

  const prev =
    opts.kind === "icon" ? group.iconObjectId : group.backgroundObjectId;

  await prisma.appGroup.update({
    where: { id: group.id },
    data:
      opts.kind === "icon"
        ? { iconObjectId: uploaded.object_id }
        : { backgroundObjectId: uploaded.object_id },
  });

  if (prev && prev !== uploaded.object_id) {
    await deleteGlassObjectBestEffort(prev, prismId);
  }

  return { objectId: uploaded.object_id };
}
