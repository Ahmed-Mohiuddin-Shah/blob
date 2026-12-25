import { Prisma } from "@prisma/client";

/**
 * SQL condition: composition revision `cr` uses this asset as an image or a mask.
 * Containment, not text search: Postgres prints jsonb with its own spacing, so a LIKE on
 * `"asset_id":"5"` never matches.
 */
export function documentUsesAsset(assetId: bigint): Prisma.Sql {
  const id = assetId.toString();
  const asMedia = JSON.stringify({ objects: [{ asset_id: id }] });
  const asMask = JSON.stringify({ objects: [{ mask_asset_id: id }] });
  return Prisma.sql`(cr.document_json @> ${asMedia}::jsonb OR cr.document_json @> ${asMask}::jsonb)`;
}
