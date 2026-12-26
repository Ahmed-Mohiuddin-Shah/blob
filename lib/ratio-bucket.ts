/** Poster ratio buckets. Named match is ~2% relative; else Other. */

export const RATIO_BUCKET = {
  r9x16: "9:16",
  r16x9: "16:9",
  r3x4: "3:4",
  r4x3: "4:3",
  r1x1: "1:1",
  r21x9: "21:9",
  other: "other",
} as const;

export const RATIO_BUCKETS = [
  RATIO_BUCKET.r9x16,
  RATIO_BUCKET.r16x9,
  RATIO_BUCKET.r3x4,
  RATIO_BUCKET.r4x3,
  RATIO_BUCKET.r1x1,
  RATIO_BUCKET.r21x9,
  RATIO_BUCKET.other,
] as const;

export type RatioBucket = (typeof RATIO_BUCKETS)[number];

const NAMED: { bucket: RatioBucket; ratio: number }[] = [
  { bucket: RATIO_BUCKET.r9x16, ratio: 9 / 16 },
  { bucket: RATIO_BUCKET.r16x9, ratio: 16 / 9 },
  { bucket: RATIO_BUCKET.r3x4, ratio: 3 / 4 },
  { bucket: RATIO_BUCKET.r4x3, ratio: 4 / 3 },
  { bucket: RATIO_BUCKET.r1x1, ratio: 1 },
  { bucket: RATIO_BUCKET.r21x9, ratio: 21 / 9 },
];

export const RATIO_MATCH_TOLERANCE = 0.02;

export function ratioBucket(width: number, height: number): RatioBucket {
  if (!(width > 0) || !(height > 0)) return RATIO_BUCKET.other;
  const actual = width / height;
  let best: RatioBucket = RATIO_BUCKET.other;
  let bestDelta = Number.POSITIVE_INFINITY;
  for (const named of NAMED) {
    const delta = Math.abs(actual - named.ratio) / named.ratio;
    if (delta <= RATIO_MATCH_TOLERANCE && delta < bestDelta) {
      best = named.bucket;
      bestDelta = delta;
    }
  }
  return best;
}

export function parseRatioBucket(raw: unknown): RatioBucket | null {
  if (typeof raw !== "string") return null;
  return RATIO_BUCKETS.includes(raw as RatioBucket)
    ? (raw as RatioBucket)
    : null;
}
