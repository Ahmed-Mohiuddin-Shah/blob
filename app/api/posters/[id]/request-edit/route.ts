import { libraryRequestEdit } from "@/lib/library-moderation-routes";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return libraryRequestEdit("poster", id, request);
}
