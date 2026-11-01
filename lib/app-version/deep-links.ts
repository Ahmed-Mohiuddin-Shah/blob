import { prisma } from "@/lib/prisma";

export type DeepLinkConfigDto = {
  androidPackageName: string | null;
  androidSha256Fingerprints: string[];
  iosTeamId: string | null;
  iosBundleId: string | null;
  pathPrefixes: string[];
  updatedAt: string | null;
};

function serialize(row: {
  androidPackageName: string | null;
  androidSha256Fingerprints: string[];
  iosTeamId: string | null;
  iosBundleId: string | null;
  pathPrefixes: string[];
  updatedAt: Date;
}): DeepLinkConfigDto {
  return {
    androidPackageName: row.androidPackageName,
    androidSha256Fingerprints: row.androidSha256Fingerprints,
    iosTeamId: row.iosTeamId,
    iosBundleId: row.iosBundleId,
    pathPrefixes: row.pathPrefixes.length ? row.pathPrefixes : ["*"],
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function getDeepLinkConfig(): Promise<DeepLinkConfigDto> {
  const row = await prisma.deepLinkConfig.findUnique({
    where: { key: "default" },
  });
  if (!row) {
    return {
      androidPackageName: null,
      androidSha256Fingerprints: [],
      iosTeamId: null,
      iosBundleId: null,
      pathPrefixes: ["*"],
      updatedAt: null,
    };
  }
  return serialize(row);
}

function cleanFingerprints(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  const out: string[] = [];
  for (const v of raw) {
    const s = String(v)
      .trim()
      .replace(/:/g, "")
      .toUpperCase();
    if (!s) continue;
    if (!/^[0-9A-F]{64}$/.test(s)) return null;
    // Digital Asset Links want colon-separated pairs
    const colon = s.match(/.{1,2}/g)?.join(":") ?? s;
    out.push(colon);
  }
  return out.slice(0, 16);
}

function cleanPaths(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  const out: string[] = [];
  for (const v of raw) {
    const s = String(v).trim().slice(0, 200);
    if (!s) continue;
    out.push(s);
  }
  return out.length ? out.slice(0, 32) : ["*"];
}

export async function upsertDeepLinkConfig(
  body: Record<string, unknown>,
  updatedById: bigint,
): Promise<DeepLinkConfigDto | { error: string }> {
  const fingerprints = cleanFingerprints(
    body.androidSha256Fingerprints ?? body.android_sha256_fingerprints,
  );
  if (fingerprints == null) {
    return {
      error:
        "androidSha256Fingerprints must be an array of SHA-256 hex fingerprints",
    };
  }
  const pathPrefixes = cleanPaths(body.pathPrefixes ?? body.path_prefixes);
  if (pathPrefixes == null) {
    return { error: "pathPrefixes must be a string array" };
  }

  const androidPackageName = optStr(
    body.androidPackageName ?? body.android_package_name,
    255,
  );
  const iosTeamId = optStr(body.iosTeamId ?? body.ios_team_id, 32);
  const iosBundleId = optStr(body.iosBundleId ?? body.ios_bundle_id, 255);

  const row = await prisma.deepLinkConfig.upsert({
    where: { key: "default" },
    create: {
      key: "default",
      androidPackageName,
      androidSha256Fingerprints: fingerprints,
      iosTeamId,
      iosBundleId,
      pathPrefixes,
      updatedById,
    },
    update: {
      androidPackageName,
      androidSha256Fingerprints: fingerprints,
      iosTeamId,
      iosBundleId,
      pathPrefixes,
      updatedById,
    },
  });
  return serialize(row);
}

function optStr(raw: unknown, max: number): string | null {
  if (raw == null || raw === "") return null;
  const s = String(raw).trim().slice(0, max);
  return s || null;
}

/** Android Digital Asset Links JSON, or null when incomplete. */
export function buildAssetLinksJson(cfg: DeepLinkConfigDto): unknown[] | null {
  if (!cfg.androidPackageName || cfg.androidSha256Fingerprints.length === 0) {
    return null;
  }
  return [
    {
      relation: ["delegate_permission/common.handle_all_urls"],
      target: {
        namespace: "android_app",
        package_name: cfg.androidPackageName,
        sha256_cert_fingerprints: cfg.androidSha256Fingerprints,
      },
    },
  ];
}

/** Apple App Site Association JSON, or null when incomplete. */
export function buildAasaJson(cfg: DeepLinkConfigDto): unknown | null {
  if (!cfg.iosTeamId || !cfg.iosBundleId) return null;
  const appID = `${cfg.iosTeamId}.${cfg.iosBundleId}`;
  const paths = cfg.pathPrefixes.length ? cfg.pathPrefixes : ["*"];
  return {
    applinks: {
      apps: [],
      details: [
        {
          appID,
          paths,
        },
      ],
    },
  };
}
