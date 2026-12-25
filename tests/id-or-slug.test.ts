import { describe, expect, it, vi } from "vitest";
import { findByIdOrSlug } from "@/lib/id-or-slug";

const rows = [
  { id: BigInt(7), slug: "tired-cat" },
  { id: BigInt(8), slug: "404" },
];
const find = vi.fn(async (where: { id: bigint } | { slug: string }) =>
  rows.find((r) => ("id" in where ? r.id === where.id : r.slug === where.slug)) ?? null,
);

describe("findByIdOrSlug", () => {
  it("finds by id and by slug", async () => {
    expect(await findByIdOrSlug("7", find)).toBe(rows[0]);
    expect(await findByIdOrSlug("tired-cat", find)).toBe(rows[0]);
  });

  it("finds a slug made of digits", async () => {
    expect(await findByIdOrSlug("404", find)).toBe(rows[1]);
  });

  it("answers null instead of throwing", async () => {
    for (const raw of ["", "nope", "-1", "1.5", "99999999999999999999999"]) {
      expect(await findByIdOrSlug(raw, find)).toBeNull();
    }
  });
});
