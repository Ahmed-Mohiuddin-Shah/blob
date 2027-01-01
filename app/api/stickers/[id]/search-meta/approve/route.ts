import { approveSearchMeta } from "@/lib/search/meta-review";

/** Older sticker-only address of `/api/search-meta/sticker/{id}/approve`. */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return approveSearchMeta("sticker", id, request);
}
