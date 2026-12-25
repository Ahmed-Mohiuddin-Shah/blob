type Where = { id: bigint } | { slug: string };

/**
 * Looks a row up by whatever a detail URL holds. App links carry slugs, API
 * clients ids. A slug may be all digits, so the id wins and the slug is tried next.
 */
export async function findByIdOrSlug<T>(
  raw: string,
  find: (where: Where) => Promise<T | null>,
): Promise<T | null> {
  if (/^\d{1,18}$/.test(raw)) {
    const byId = await find({ id: BigInt(raw) });
    if (byId) return byId;
  }
  return raw ? find({ slug: raw }) : null;
}
