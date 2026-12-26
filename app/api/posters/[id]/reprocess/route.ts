import { libraryReprocess } from "@/lib/library-moderation-routes";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return libraryReprocess("poster", id);
}
