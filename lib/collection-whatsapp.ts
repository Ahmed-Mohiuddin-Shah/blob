/** Collection WhatsApp pack membership: stickers + post slides, 3–30. */

import { COLLECTION_ITEM } from "@/lib/collections";
import {
  MAX_WHATSAPP_PACK,
  MIN_WHATSAPP_PACK,
} from "@/lib/library";

export type WhatsAppPackItem = {
  subjectType: string;
  subjectId: string;
};

export function collectionWhatsAppItems(
  items: { subjectType: string; subjectId: bigint | string }[],
): WhatsAppPackItem[] {
  return items
    .filter(
      (i) =>
        i.subjectType === COLLECTION_ITEM.sticker ||
        i.subjectType === COLLECTION_ITEM.postSlide,
    )
    .map((i) => ({
      subjectType: i.subjectType,
      subjectId: String(i.subjectId),
    }));
}

export function whatsappPackCountError(count: number): string | null {
  if (count < MIN_WHATSAPP_PACK) {
    return `WhatsApp packs need ${MIN_WHATSAPP_PACK}–${MAX_WHATSAPP_PACK} stickers or slides`;
  }
  if (count > MAX_WHATSAPP_PACK) {
    return `WhatsApp packs need ${MIN_WHATSAPP_PACK}–${MAX_WHATSAPP_PACK} stickers or slides`;
  }
  return null;
}
