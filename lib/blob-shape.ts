const SHAPES = ["blob-a", "blob-b", "blob-c", "blob-d"] as const;

/** Blob outline class for an item. The same id always gets the same shape, here and in the app. */
export function blobShape(id: string, shift = 0): string {
  let sum = shift;
  for (let i = 0; i < id.length; i++) sum += id.charCodeAt(i);
  return SHAPES[sum % SHAPES.length]!;
}
