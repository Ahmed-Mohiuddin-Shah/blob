import { approveSearchMeta } from "@/lib/search/meta-review";

export async function POST(
  request: Request,
  context: { params: Promise<{ type: string; id: string }> },
) {
  const { type, id } = await context.params;
  return approveSearchMeta(type, id, request);
}
