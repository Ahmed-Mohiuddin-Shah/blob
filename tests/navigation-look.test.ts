import { describe, expect, it } from "vitest";
import { blobShape } from "@/lib/blob-shape";
import { navDirection, pageKey } from "@/lib/nav-direction";

describe("page transitions", () => {
  it("slides forward into a page and back out of it", () => {
    expect(navDirection("/stickers", "/stickers/cat")).toBe("forward");
    expect(navDirection("/stickers/cat", "/stickers")).toBe("back");
  });

  it("crossfades between tabs, siblings and home", () => {
    expect(navDirection("/stickers", "/prints")).toBe("across");
    expect(navDirection("/stickers/cat", "/stickers/dog")).toBe("across");
    expect(navDirection("/", "/stickers")).toBe("across");
    expect(navDirection("/stickers", "/stickers")).toBe("across");
  });

  it("keeps pages that share a menu in place", () => {
    expect(pageKey("/profile/uploads")).toBe(pageKey("/profile/settings"));
    expect(pageKey("/stickers/cat")).not.toBe(pageKey("/stickers"));
  });
});

describe("blobShape", () => {
  it("gives an item the same outline as the app does", () => {
    // Sum of char codes, modulo four. See BlobBorder.of in the Flutter app.
    expect(blobShape("29")).toBe("blob-d");
    expect(blobShape("29")).toBe(blobShape("29"));
    expect(blobShape("29", 1)).toBe("blob-a");
  });
});
