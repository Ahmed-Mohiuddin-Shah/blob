import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  sticker: { findUnique: vi.fn() },
  favorite: { findUnique: vi.fn() },
  user: { findUnique: vi.fn() },
  compositionRevision: { findUnique: vi.fn() },
}));
const session = vi.hoisted(() => ({ user: null as null | Record<string, unknown> }));

vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/auth", () => ({
  getSession: async () =>
    session.user ? { user: { id: String(session.user.id) } } : null,
}));
vi.mock("@/lib/session-user", () => ({ sessionUser: async () => session.user }));
vi.mock("@/lib/sticker-reject", () => ({ purgeSticker: vi.fn() }));
vi.mock("@/lib/composition", () => ({ parseDocumentJson: (d: unknown) => d }));
vi.mock("blob-editor/core", () => ({ remixDeepCopy: (d: unknown) => d }));

import { GET } from "@/app/api/stickers/[id]/route";
import { GET as remixSource } from "@/app/api/stickers/[id]/remix-source/route";

const member = (id: number, role = "member") => ({
  id: BigInt(id),
  role,
  accountStatus: "active",
});
const base = {
  id: BigInt(37),
  slug: "tired-cat",
  title: "Tired cat",
  visibility: "public",
  moderationStatus: "approved",
  processingStatus: "ready",
  uploadedById: BigInt(1),
  createdById: BigInt(1),
  likesCount: 2,
  createdBy: { username: "egg", displayName: "Egg" },
  blobber: null,
  category: null,
  tags: [],
  media: [],
  remixedFrom: null,
  composition: { id: BigInt(5), currentRevisionId: BigInt(6) },
};
let sticker: Record<string, unknown>;

type Handler = (
  request: Request,
  context: { params: Promise<{ id: string }> },
) => Promise<Response>;
const call = async (id: string, handler: Handler = GET) => {
  const res = await handler(new Request("http://localhost"), {
    params: Promise.resolve({ id }),
  });
  return { status: res.status, body: await res.json() };
};
const signIn = (user: ReturnType<typeof member> | null) => {
  session.user = user;
  db.user.findUnique.mockResolvedValue(user);
};

beforeEach(() => {
  vi.clearAllMocks();
  signIn(null);
  sticker = { ...base };
  db.sticker.findUnique.mockImplementation(async ({ where }) =>
    where.id === base.id || where.slug === base.slug ? sticker : null,
  );
  db.favorite.findUnique.mockResolvedValue(null);
  db.compositionRevision.findUnique.mockResolvedValue({
    documentJson: { objects: [] },
  });
});

describe("GET /api/stickers/[id]", () => {
  it("takes an id or a slug, and answers 404 for anything else", async () => {
    expect((await call("37")).body.slug).toBe("tired-cat");
    expect((await call("tired-cat")).body.id).toBe("37");
    expect((await call("not-a-sticker")).status).toBe(404);
  });

  it("tells who may edit and whether it is a favourite", async () => {
    expect((await call("37")).body).toMatchObject({
      canEdit: false,
      favourited: false,
    });
    signIn(member(1));
    db.favorite.findUnique.mockResolvedValue({ id: BigInt(1) });
    expect((await call("37")).body).toMatchObject({
      canEdit: true,
      favourited: true,
    });
    signIn(member(2));
    expect((await call("37")).body.canEdit).toBe(false);
  });

  it("names the original only to those who can open it", async () => {
    const parent = { ...base, id: BigInt(9), slug: "old", title: "Old" };
    sticker.remixedFrom = parent;
    expect((await call("37")).body.remixedFrom).toEqual({
      id: "9",
      slug: "old",
      title: "Old",
    });
    sticker.remixedFrom = { ...parent, visibility: "private" };
    expect((await call("37")).body.remixedFrom).toBeNull();
  });
});

describe("GET /api/stickers/[id]/remix-source", () => {
  const source = () => call("tired-cat", remixSource);

  it("needs a member who can upload", async () => {
    expect((await source()).status).toBe(401);
    signIn({ ...member(2), accountStatus: "pending" });
    expect((await source()).status).toBe(403);
  });

  it("gives the design of a sticker the member can open", async () => {
    signIn(member(2));
    expect((await source()).body).toEqual({
      document: { objects: [] },
      compositionId: "5",
      title: "Remix of Tired cat",
    });
  });

  it("hides private stickers and ones without a design", async () => {
    signIn(member(2));
    sticker.visibility = "private";
    expect((await source()).status).toBe(404);
    sticker = { ...base, composition: null };
    expect((await source()).status).toBe(404);
  });
});
