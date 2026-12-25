import { createCanvas } from "@napi-rs/canvas";
import { addText, createEmptyDocument, renderFrame } from "blob-editor";
import { describe, expect, it } from "vitest";
import { ensureNodeCanvas } from "../lib/node-canvas";

describe("text on the server", () => {
  it("uses Anton, where the browser editor puts it", async () => {
    ensureNodeCanvas();
    const doc = addText(createEmptyDocument(), {
      text: "HHHH",
      font_size: 120,
      style: { fill: "#ffffff", stroke: "#000000", stroke_width: 0 },
      transform: { x: 400, y: 300, scale_x: 1, scale_y: 1, rotation: 0 },
    });
    const frame = (await renderFrame(doc, 0, () => null)) as unknown as ReturnType<typeof createCanvas>;
    const { data } = frame.getContext("2d").getImageData(0, 0, 1024, 1024);
    let [l, t, r, b] = [1024, 1024, 0, 0];
    for (let i = 3; i < data.length; i += 4) {
      if (data[i]! < 40) continue;
      const x = ((i - 3) / 4) % 1024;
      const y = Math.floor((i - 3) / 4 / 1024);
      [l, t, r, b] = [Math.min(l, x), Math.min(t, y), Math.max(r, x), Math.max(b, y)];
    }
    // Measured in Chromium with the same font: x 284 to 515, y 230 to 333.
    for (const [got, want] of [[l, 284], [t, 230], [r, 515], [b, 333]]) expect(Math.abs(got! - want!)).toBeLessThanOrEqual(2);
  });
});
