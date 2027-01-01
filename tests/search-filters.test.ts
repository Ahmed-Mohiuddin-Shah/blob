import { describe, expect, it } from "vitest";
import {
  hitType,
  indexFilter,
  parseSearchFilters,
} from "@/lib/search/filters";

describe("search filters", () => {
  it("adds no filter when nothing is asked for", () => {
    expect(indexFilter("stickers")).toBe("");
    expect(indexFilter("blobbers", {})).toBe("");
  });

  it("tells clips and posts apart in their shared index", () => {
    expect(indexFilter("clips", { types: ["clip"] })).toBe('kind = "clip"');
    expect(indexFilter("clips", { types: ["post"] })).toBe('kind = "post"');
    expect(indexFilter("clips", { types: ["clip", "post"] })).toBe("");
  });

  it("skips indexes that cannot match", () => {
    expect(indexFilter("stickers", { types: ["poster"] })).toBeNull();
    expect(indexFilter("collections", { category: "cats" })).toBeNull();
    expect(indexFilter("blobbers", { hasAudio: false })).toBeNull();
    expect(indexFilter("posters", { category: "cats" })).toBe(
      'categorySlug = "cats"',
    );
  });

  it("matches human or AI tags and combines conditions", () => {
    expect(indexFilter("posters", { tags: ["CAT", "RAIN"], mediaKind: "image" })).toBe(
      '(tags IN ["CAT", "RAIN"] OR aiVisualTags IN ["CAT", "RAIN"]) AND mediaKind = "image"',
    );
    expect(indexFilter("clips", { hasAudio: false })).toBe("hasAudio = false");
  });

  it("escapes values so they cannot change the filter", () => {
    expect(indexFilter("stickers", { category: 'x" OR id > "0' })).toBe(
      'categorySlug = "x\\" OR id > \\"0"',
    );
    expect(indexFilter("stickers", { category: "a\\" })).toBe(
      'categorySlug = "a\\\\"',
    );
  });

  it("reads query strings and drops values it does not know", () => {
    expect(
      parseSearchFilters({
        types: "poster,nonsense, clip",
        tags: "CAT, RAIN",
        mediaKind: "hologram",
        hasAudio: "true",
        blobberId: "12; DROP",
      }),
    ).toEqual({
      types: ["poster", "clip"],
      tags: ["CAT", "RAIN"],
      hasAudio: true,
    });
  });

  it("names the type of each hit", () => {
    expect(hitType({ index: "clips", id: "post-3" })).toBe("post");
    expect(hitType({ index: "clips", id: "clip-3" })).toBe("clip");
    expect(hitType({ index: "prints", id: "sheet-3" })).toBe("print");
  });
});
