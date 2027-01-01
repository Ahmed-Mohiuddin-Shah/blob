import { keepSearchMeta } from "@/lib/search/meta-review";

/** Older sticker-only address of `/api/search-meta/sticker/{id}/keep`. */
export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return keepSearchMeta("sticker", id);
}
