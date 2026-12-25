import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ sticker: { findUnique: vi.fn() } }));
const session = vi.hoisted(() => ({ user: null as null | Record<string, unknown> }));
const make = vi.hoisted(() => ({ file: vi.fn() }));

vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/session-user", () => ({ sessionUser: async () => session.user }));
vi.mock("@/lib/glass", () => ({
  getGlass: vi.fn(),
  getPublicPrismId: vi.fn(),
  glassPublicObjectUrl: vi.fn(),
}));
vi.mock("@/lib/whatsapp-sticker", async (original) => ({
  ...(await original<typeof import("@/lib/whatsapp-sticker")>()),
  whatsappFile: make.file,
}));

import { GET } from "@/app/api/stickers/[id]/whatsapp/[part]/route";
import { BusyError, NoSoundError } from "@/lib/whatsapp-sticker";

const media = (kind: string, mimeType: string, hasAudio = false) => ({
  kind,
  mimeType,
  hasAudio,
  status: "ready",
  glassObjectId: `${kind}-1`,
  glassPrismId: "p",
});
const image = media("image", "image/png");
const video = media("video", "video/mp4", true);
let sticker: Record<string, unknown>;

const call = (part: string, query = "") =>
  GET(new Request(`http://localhost/x${query}`), {
    params: Promise.resolve({ id: "37", part }),
  });

beforeEach(() => {
  vi.clearAllMocks();
  session.user = null;
  make.file.mockResolvedValue(Buffer.from("ok"));
  sticker = {
    id: BigInt(37),
    visibility: "public",
    moderationStatus: "approved",
    processingStatus: "ready",
    uploadedById: BigInt(1),
    createdById: BigInt(1),
    blobber: null,
    media: [image, video],
  };
  db.sticker.findUnique.mockImplementation(async () => sticker);
});

describe("access", () => {
  it("lets everyone have public stickers, cached", async () => {
    const res = await call("animation", "?start=2&length=3");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/webp");
    expect(res.headers.get("cache-control")).toContain("public");
    expect(make.file.mock.calls[0]![0]).toMatchObject({
      part: "animation",
      sourceId: "video-1",
      trim: { start: 2, length: 3 },
    });
  });

  it("hides private stickers from others, and never caches them for all", async () => {
    sticker.visibility = "private";
    expect((await call("animation")).status).toBe(404);
    expect(make.file).not.toHaveBeenCalled();
    session.user = { id: BigInt(1), role: "member", accountStatus: "active" };
    const res = await call("animation");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("private");
  });
});

describe("what it makes", () => {
  it("has no sound for a sticker without any", async () => {
    sticker.media = [image, { ...video, hasAudio: false }];
    expect((await call("sound")).status).toBe(404);
    sticker.media = [image, video];
    make.file.mockRejectedValue(new NoSoundError());
    expect((await call("sound")).status).toBe(404);
  });

  it("falls back to the picture", async () => {
    sticker.media = [image];
    expect((await call("animation")).status).toBe(200);
    expect(make.file.mock.calls[0]![0].sourceId).toBe("image-1");
  });

  it("refuses unknown parts and bad trims", async () => {
    expect((await call("poster")).status).toBe(404);
    expect((await call("animation", "?length=30")).status).toBe(400);
  });

  it("asks to wait when it is busy", async () => {
    make.file.mockRejectedValue(new BusyError());
    const res = await call("animation");
    expect(res.status).toBe(503);
    expect(res.headers.get("retry-after")).toBe("5");
  });
});
