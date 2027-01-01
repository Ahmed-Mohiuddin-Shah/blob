/**
 * Shared ops probes for GET /api/health and /profile/workers.
 */

import net from "node:net";
import tls from "node:tls";
import {
  idempotencyKey,
  JOB_STATUS,
  JOB_TYPE,
  CATALOG_REINDEX_SUBJECT_ID,
} from "@/lib/jobs/types";
import { prisma } from "@/lib/prisma";

export type ConnProbe = {
  name: string;
  configured: boolean;
  host: string | null;
  ok: boolean | null;
  latencyMs: number | null;
};

export type MeiliProbe = {
  configured: boolean;
  host: string | null;
  ok: boolean | null;
  latencyMs: number | null;
};

const PROBE_MS = 3000;

/** Strip userinfo so health UIs never echo Redis/DB passwords. */
export function publicConnHost(raw: string | null | undefined): string | null {
  const s = raw?.trim();
  if (!s) return null;
  try {
    const u = new URL(s);
    u.username = "";
    u.password = "";
    return u.toString().replace(/\/$/, "");
  } catch {
    return s.replace(/\/\/[^/@]+@/, "//");
  }
}

async function probeHttp(
  name: string,
  url: string | null,
  init?: RequestInit & { reachable?: boolean; displayHost?: string | null },
): Promise<ConnProbe> {
  const host = init?.displayHost ?? (url ? publicConnHost(url) ?? url : null);
  if (!url) {
    return { name, configured: false, host: null, ok: null, latencyMs: null };
  }
  const started = Date.now();
  const { reachable, displayHost, ...fetchInit } = init ?? {};
  void displayHost;
  try {
    const res = await fetch(url, {
      ...fetchInit,
      signal: AbortSignal.timeout(PROBE_MS),
    });
    return {
      name,
      configured: true,
      host,
      ok: reachable ? true : res.ok,
      latencyMs: Date.now() - started,
    };
  } catch {
    return {
      name,
      configured: true,
      host,
      ok: false,
      latencyMs: Date.now() - started,
    };
  }
}

export async function probePostgres(): Promise<ConnProbe> {
  const host = publicConnHost(process.env.DATABASE_URL);
  const started = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    return {
      name: "Postgres",
      configured: true,
      host,
      ok: true,
      latencyMs: Date.now() - started,
    };
  } catch {
    return {
      name: "Postgres",
      configured: Boolean(process.env.DATABASE_URL?.trim()),
      host,
      ok: false,
      latencyMs: Date.now() - started,
    };
  }
}

function redisCmd(args: string[]): string {
  return `*${args.length}\r\n${args
    .map((a) => `$${Buffer.byteLength(a)}\r\n${a}\r\n`)
    .join("")}`;
}

/** RESP PING. No redis client dependency. */
export async function probeRedis(): Promise<ConnProbe> {
  const raw = process.env.REDIS_URL?.trim() || "";
  if (!raw) {
    return {
      name: "Redis",
      configured: false,
      host: null,
      ok: null,
      latencyMs: null,
    };
  }
  const host = publicConnHost(raw);
  const started = Date.now();
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return {
      name: "Redis",
      configured: true,
      host,
      ok: false,
      latencyMs: Date.now() - started,
    };
  }
  const port = Number(parsed.port || "6379");
  const password = decodeURIComponent(parsed.password || "");
  const user = decodeURIComponent(parsed.username || "");
  const db = parsed.pathname.replace(/^\//, "");
  const cmds: string[] = [];
  if (password) {
    cmds.push(user ? redisCmd(["AUTH", user, password]) : redisCmd(["AUTH", password]));
  }
  if (db && db !== "0") cmds.push(redisCmd(["SELECT", db]));
  cmds.push(redisCmd(["PING"]));
  const payload = cmds.join("");

  const ok = await new Promise<boolean>((resolve) => {
    const sock =
      parsed.protocol === "rediss:"
        ? tls.connect({ host: parsed.hostname, port, servername: parsed.hostname })
        : net.connect({ host: parsed.hostname, port });
    const done = (v: boolean) => {
      sock.removeAllListeners();
      sock.destroy();
      resolve(v);
    };
    const timer = setTimeout(() => done(false), PROBE_MS);
    let buf = "";
    sock.setEncoding("utf8");
    sock.on("connect", () => sock.write(payload));
    sock.on("data", (chunk) => {
      buf += chunk;
      if (buf.includes("+PONG")) {
        clearTimeout(timer);
        done(true);
      } else if (buf.includes("-ERR") || buf.includes("-NOAUTH") || buf.includes("-WRONGPASS")) {
        clearTimeout(timer);
        done(false);
      }
    });
    sock.on("error", () => {
      clearTimeout(timer);
      done(false);
    });
    sock.on("close", () => {
      clearTimeout(timer);
      done(buf.includes("+PONG"));
    });
  });

  return {
    name: "Redis",
    configured: true,
    host,
    ok,
    latencyMs: Date.now() - started,
  };
}

export type ReindexJobStats = {
  status: string;
  ownerAppInstanceId: string | null;
  leaseExpiresAt: string | null;
  attempts: number;
  lastError: string | null;
  updatedAt: string;
} | null;

export type JobQueueStats = {
  pending: number;
  leased: number;
  running: number;
  byType: Array<{ type: string; status: string; count: number }>;
};

export async function probeMeili(): Promise<MeiliProbe> {
  const host = process.env.MEILI_HOST?.replace(/\/$/, "") || null;
  const row = await probeHttp("Meilisearch", host ? `${host}/health` : null);
  return {
    configured: row.configured,
    host,
    ok: row.ok,
    latencyMs: row.latencyMs,
  };
}

export async function probeConnections(): Promise<ConnProbe[]> {
  const glass = process.env.GLASS_API_URL?.replace(/\/$/, "") || "";
  const ollama = process.env.OLLAMA_BASE_URL?.replace(/\/$/, "") || "";
  const ollamaKey = process.env.OLLAMA_API_KEY?.trim();
  const clip = process.env.MEILI_MULTIMODAL_URL?.replace(/\/$/, "") || "";
  const clipKey = process.env.MEILI_MULTIMODAL_API_KEY?.trim();
  const whisper = process.env.WHISPER_BASE_URL?.trim().replace(/\/$/, "") || "";
  const whisperKey = process.env.WHISPER_API_KEY?.trim();
  const zitadel = process.env.ZITADEL_DOMAIN?.replace(/\/$/, "") || "";
  const meiliHost = process.env.MEILI_HOST?.replace(/\/$/, "") || "";

  const [postgres, redis, meili, glassRow, ollamaRow, clipRow, whisperRow, zitadelRow] =
    await Promise.all([
      probePostgres(),
      probeRedis(),
      probeHttp("Meilisearch", meiliHost ? `${meiliHost}/health` : null, {
        displayHost: meiliHost || null,
      }),
      probeHttp("Glass", glass || null, {
        reachable: true,
        displayHost: glass || null,
      }),
      probeHttp(
        "Ollama",
        ollama ? `${ollama}/api/tags` : null,
        {
          displayHost: ollama || null,
          ...(ollamaKey
            ? { headers: { Authorization: `Bearer ${ollamaKey}` } }
            : {}),
        },
      ),
      probeHttp("CLIP", clip ? `${clip}/health` : null, {
        displayHost: clip || null,
        ...(clipKey
          ? { headers: { Authorization: `Bearer ${clipKey}` } }
          : {}),
      }),
      probeHttp("Whisper", whisper ? `${whisper}/health` : null, {
        displayHost: whisper || null,
        ...(whisperKey
          ? { headers: { Authorization: `Bearer ${whisperKey}` } }
          : {}),
      }),
      probeHttp(
        "Zitadel",
        zitadel ? `${zitadel}/.well-known/openid-configuration` : null,
        { displayHost: zitadel || null },
      ),
    ]);

  return [postgres, redis, meili, glassRow, ollamaRow, clipRow, whisperRow, zitadelRow];
}

export async function getCatalogReindexStats(): Promise<ReindexJobStats> {
  const key = idempotencyKey(
    JOB_TYPE.catalogReindex,
    CATALOG_REINDEX_SUBJECT_ID,
  );
  const job = await prisma.job.findUnique({
    where: { idempotencyKey: key },
    select: {
      status: true,
      ownerAppInstanceId: true,
      leaseExpiresAt: true,
      attempts: true,
      lastError: true,
      updatedAt: true,
    },
  });
  if (!job) return null;
  return {
    status: job.status,
    ownerAppInstanceId: job.ownerAppInstanceId,
    leaseExpiresAt: job.leaseExpiresAt?.toISOString() ?? null,
    attempts: job.attempts,
    lastError: job.lastError,
    updatedAt: job.updatedAt.toISOString(),
  };
}

export async function getJobQueueStats(): Promise<JobQueueStats> {
  const [pending, leased, running, grouped] = await Promise.all([
    prisma.job.count({ where: { status: JOB_STATUS.pending } }),
    prisma.job.count({ where: { status: JOB_STATUS.leased } }),
    prisma.job.count({ where: { status: JOB_STATUS.running } }),
    prisma.job.groupBy({
      by: ["type", "status"],
      where: {
        status: {
          in: [JOB_STATUS.pending, JOB_STATUS.leased, JOB_STATUS.running],
        },
      },
      _count: { _all: true },
    }),
  ]);
  return {
    pending,
    leased,
    running,
    byType: grouped.map((g) => ({
      type: g.type,
      status: g.status,
      count: g._count._all,
    })),
  };
}
