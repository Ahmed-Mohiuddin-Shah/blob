import net from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { resolveAppInstanceId } from "@/lib/jobs/app-instance";
import { probeRedis, publicConnHost } from "@/lib/jobs/ops-stats";

describe("resolveAppInstanceId", () => {
  it("prefers APP_INSTANCE_ID and otherwise uses hostname", () => {
    expect(resolveAppInstanceId(" app-1 ", "ignored-host")).toBe("app-1");
    expect(resolveAppInstanceId("", "blob-app")).toBe("blob-app");
    expect(resolveAppInstanceId(undefined, "  ")).toBe("app");
  });

  it("does not append a random suffix", () => {
    expect(resolveAppInstanceId(undefined, "14113e8a85f0")).toBe("14113e8a85f0");
  });
});

describe("publicConnHost", () => {
  it("strips redis and postgres passwords", () => {
    expect(publicConnHost("redis://:secret@192.168.40.51:6379/4")).toBe(
      "redis://192.168.40.51:6379/4",
    );
    expect(
      publicConnHost("postgresql://blob:change-me@localhost:5433/blob?schema=public"),
    ).toBe("postgresql://localhost:5433/blob?schema=public");
  });
});

describe("probeRedis", () => {
  const prev = process.env.REDIS_URL;

  afterEach(() => {
    if (prev === undefined) delete process.env.REDIS_URL;
    else process.env.REDIS_URL = prev;
  });

  it("skips when REDIS_URL is unset", async () => {
    delete process.env.REDIS_URL;
    await expect(probeRedis()).resolves.toMatchObject({
      configured: false,
      ok: null,
    });
  });

  it("PINGs a local RESP server", async () => {
    const server = net.createServer((sock) => {
      sock.on("data", () => sock.write("+PONG\r\n"));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("no port");
    process.env.REDIS_URL = `redis://127.0.0.1:${addr.port}`;
    try {
      await expect(probeRedis()).resolves.toMatchObject({
        configured: true,
        ok: true,
      });
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve())),
      );
    }
  });
});
