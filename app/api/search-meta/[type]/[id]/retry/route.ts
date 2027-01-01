import { retrySearchMeta } from "@/lib/search/meta-review";

export async function POST(
  _request: Request,
  context: { params: Promise<{ type: string; id: string }> },
) {
  const { type, id } = await context.params;
  return retrySearchMeta(type, id);
}
