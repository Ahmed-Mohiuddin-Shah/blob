import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  users: [] as Record<string, unknown>[],
  granted: null as string[] | null,
  lookupFails: false,
  setUserRole: vi.fn(async () => {}),
}));

// `lib/prisma` reuses a client that is already there.
vi.hoisted(() => {
  (globalThis as { prisma?: unknown }).prisma = {
    user: {
      findUnique: async ({ where }: { where: { zitadelId: string } }) =>
        db.users.find((u) => u.zitadelId === where.zitadelId) ?? null,
      findFirst: async () => ({ id: BigInt(1) }),
      count: async () => db.users.length + 1,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        await new Promise((r) => setTimeout(r, 5));
        if (db.users.some((u) => u.zitadelId === data.zitadelId)) {
          throw Object.assign(new Error("exists"), { code: "P2002" });
        }
        db.users.push(data);
      },
    },
  };
});
vi.mock("@/modules/app-version", () => ({
  ensureDefaultGroup: async () => ({ id: "1" }),
}));
vi.mock("@/lib/app-version/prisma-repo", () => ({ prismaAppVersionRepo: {} }));
vi.mock("@/lib/jobs/auth", () => ({
  bearerFromRequest: (r: Request) =>
    r.headers.get("authorization")?.replace("Bearer ", "") ?? null,
}));
vi.mock("@/lib/zitadel-jwt", () => ({
  verifyAccessToken: async (token: string) => {
    if (!token.startsWith("good-")) throw new Error("bad token");
    return { sub: token.slice(5) };
  },
}));
vi.mock("@/lib/zitadel-mgmt", () => ({
  zitadelProjectId: () => "p1",
  setUserRole: db.setUserRole,
  grantedRoleKeys: async () => {
    if (db.lookupFails) throw new Error("down");
    return db.granted;
  },
}));

import { authUser } from "@/lib/auth-user";

const userinfo = vi.fn();
const app = (token: string) =>
  new Request("https://blob.test/api/me", {
    headers: { authorization: `Bearer ${token}` },
  });

beforeEach(() => {
  process.env.ZITADEL_DOMAIN = "https://auth.test/";
  db.users = [];
  db.granted = null;
  db.lookupFails = false;
  db.setUserRole.mockClear();
  userinfo.mockReset().mockImplementation(async () =>
    Response.json({ sub: "ada123", name: "Ada", email: "ada@example.com" }),
  );
  vi.stubGlobal("fetch", userinfo);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("first sign-in through the app", () => {
  it("creates the account once, even for requests at the same time", async () => {
    const found = await Promise.all(
      [1, 2, 3].map(() => authUser(app("good-ada123"))),
    );
    expect(found.every((u) => u?.displayName === "Ada")).toBe(true);
    expect(db.users).toHaveLength(1);
    expect(db.users[0]).toMatchObject({ role: "user", accountStatus: "active" });
    expect(db.setUserRole).toHaveBeenCalledOnce();

    await authUser(app("good-ada123"));
    expect(userinfo).toHaveBeenCalledOnce();
  });

  it("keeps a role given before the first visit", async () => {
    db.granted = ["member"];
    expect((await authUser(app("good-ada123")))?.role).toBe("member");
    expect(db.setUserRole).not.toHaveBeenCalled();
  });

  it("never overwrites roles it could not read", async () => {
    db.lookupFails = true;
    expect((await authUser(app("good-ada123")))?.role).toBe("user");
    expect(db.setUserRole).not.toHaveBeenCalled();
  });

  it("creates nothing for a bad token, another person, or no email", async () => {
    expect(await authUser(app("bad"))).toBeNull();
    expect(await authUser(app("good-someone-else"))).toBeNull();
    userinfo.mockImplementation(async () => Response.json({ sub: "ada123" }));
    expect(await authUser(app("good-ada123"))).toBeNull();
    expect(db.users).toHaveLength(0);
  });

  it("leaves website cookies to the website's own callback", async () => {
    const page = new Request("https://blob.test/", {
      headers: { cookie: "blob_at=good-ada123" },
    });
    expect(await authUser(page)).toBeNull();
    expect(userinfo).not.toHaveBeenCalled();
  });
});
