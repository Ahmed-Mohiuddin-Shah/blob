import { describe, expect, it } from "vitest";
import { homeFeaturedIds, homeSheetIds } from "@/lib/landing";

const rows = (...ids: number[]) => ids.map((id) => ({ id: BigInt(id) }));
const ids = (...n: number[]) => n.map(BigInt);

describe("homeSheetIds", () => {
  it("shows the latest two when none are chosen", () => {
    expect(homeSheetIds([], [], rows(7, 6))).toEqual(ids(7, 6));
  });

  it("keeps the chosen order", () => {
    expect(homeSheetIds(ids(2, 5), rows(5, 2), rows(7, 6))).toEqual(ids(2, 5));
  });

  it("fills a free place with the latest, never the same sheet twice", () => {
    expect(homeSheetIds(ids(7), rows(7), rows(7, 6))).toEqual(ids(7, 6));
  });

  it("skips a chosen sheet that is gone", () => {
    expect(homeSheetIds(ids(3, 5), rows(5), rows(7, 6))).toEqual(ids(5, 7));
  });
});

describe("homeFeaturedIds", () => {
  it("falls back to latest when none are chosen", () => {
    expect(homeFeaturedIds([], [], rows(4, 3, 2), 6)).toEqual(ids(4, 3, 2));
  });
});
