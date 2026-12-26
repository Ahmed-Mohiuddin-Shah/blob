import { submitLibraryClaim } from "@/lib/library-claims";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return submitLibraryClaim("poster", request, id);
}
