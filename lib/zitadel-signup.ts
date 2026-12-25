import { attributesFromClaims } from "@/lib/zitadel-user-mapper";
import {
  ACCOUNT_STATUS,
  BLOB_ROLE,
  highestRole,
  rolesFromClaims,
  type BlobRole,
} from "@/lib/roles";
import { grantedRoleKeys, setUserRole, zitadelProjectId } from "@/lib/zitadel-mgmt";

async function getPrisma() {
  const { prisma } = await import("@/lib/prisma");
  return prisma;
}

type PrismaClient = Awaited<ReturnType<typeof getPrisma>>;

/**
 * One-shot: if no local superadmin exists, promote the lowest-id admin
 * via Zitadel + local mirror. Returns that user's id when promoted.
 */
async function ensureBootstrapSuperadmin(
  prisma: PrismaClient,
): Promise<bigint | null> {
  const has = await prisma.user.findFirst({
    where: { role: BLOB_ROLE.superadmin },
    select: { id: true },
  });
  if (has) return null;

  const firstAdmin = await prisma.user.findFirst({
    where: { role: BLOB_ROLE.admin },
    orderBy: { id: "asc" },
  });
  if (!firstAdmin) return null;

  try {
    await setUserRole(firstAdmin.zitadelId, BLOB_ROLE.superadmin);
  } catch (err) {
    console.warn("Zitadel bootstrap superadmin skipped:", err);
  }
  await prisma.user.update({
    where: { id: firstAdmin.id },
    data: { role: BLOB_ROLE.superadmin },
  });
  return firstAdmin.id;
}

/** The role a new account starts with, and whether Zitadel must be told. */
async function startingRole(
  zitadelId: string,
  claimed: BlobRole,
): Promise<{ role: BlobRole; assign: boolean }> {
  try {
    // App tokens carry no roles. Someone made a member before their first
    // visit must not be reset to `user`.
    const granted = await grantedRoleKeys(zitadelId);
    const role = highestRole([claimed, ...(granted ?? [])]);
    return { role, assign: !granted?.includes(role) };
  } catch (err) {
    console.warn("Zitadel role lookup on signup skipped:", err);
    return { role: claimed, assign: false };
  }
}

/** Upsert local user from OIDC claims (website callback, first app request). */
export async function upsertUserFromClaims(
  claims: Record<string, unknown>,
): Promise<{ zitadelId: string }> {
  const sub = claims.sub;
  if (typeof sub !== "string" || !sub) {
    throw new Error("OIDC claims missing sub");
  }

  const prisma = await getPrisma();
  const attrs = attributesFromClaims({
    sub,
    name: typeof claims.name === "string" ? claims.name : undefined,
    email: typeof claims.email === "string" ? claims.email : undefined,
    email_verified: Boolean(claims.email_verified),
    preferred_username:
      typeof claims.preferred_username === "string"
        ? claims.preferred_username
        : undefined,
  });

  const claimedRole = rolesFromClaims(claims, zitadelProjectId());

  const existing = await prisma.user.findUnique({
    where: { zitadelId: attrs.zitadelId },
  });

  if (!existing) {
    const userCount = await prisma.user.count();
    const { role, assign } =
      userCount === 0
        ? { role: BLOB_ROLE.superadmin, assign: true }
        : await startingRole(attrs.zitadelId, claimedRole);
    const { ensureDefaultGroup } = await import("@/modules/app-version");
    const { prismaAppVersionRepo } = await import(
      "@/lib/app-version/prisma-repo"
    );
    const publicGroup = await ensureDefaultGroup(prismaAppVersionRepo);
    await prisma.user.create({
      data: {
        zitadelId: attrs.zitadelId,
        username: attrs.username,
        displayName: attrs.displayName,
        email: attrs.email,
        emailVerifiedAt: attrs.emailVerifiedAt,
        role,
        accountStatus: ACCOUNT_STATUS.active,
        appGroupId: BigInt(publicGroup.id),
      },
    });
    if (assign) {
      try {
        await setUserRole(attrs.zitadelId, role);
      } catch (err) {
        console.warn("Zitadel setUserRole on signup skipped:", err);
      }
    }
  } else {
    const promotedId = await ensureBootstrapSuperadmin(prisma);
    let role: BlobRole = claimedRole;
    if (promotedId !== null && existing.id === promotedId) {
      role = BLOB_ROLE.superadmin;
    } else if (existing.role === BLOB_ROLE.superadmin) {
      role = BLOB_ROLE.superadmin;
      if (claimedRole !== BLOB_ROLE.superadmin) {
        try {
          await setUserRole(attrs.zitadelId, BLOB_ROLE.superadmin);
        } catch (err) {
          console.warn("Zitadel re-assert superadmin skipped:", err);
        }
      }
    }
    await prisma.user.update({
      where: { id: existing.id },
      data: {
        displayName: attrs.displayName,
        email: attrs.email,
        emailVerifiedAt: attrs.emailVerifiedAt,
        role,
      },
    });
  }

  return { zitadelId: attrs.zitadelId };
}
