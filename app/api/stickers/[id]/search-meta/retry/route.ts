import { retrySearchMeta } from "@/lib/search/meta-review";

/** Older sticker-only address of `/api/search-meta/sticker/{id}/retry`. */
export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return retrySearchMeta("sticker", id);
}
