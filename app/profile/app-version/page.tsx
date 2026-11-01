import { AppVersionCms } from "@/components/app-version-cms";
import { getDeepLinkConfig } from "@/lib/app-version/deep-links";
import { prismaAppVersionRepo } from "@/lib/app-version/prisma-repo";
import { requireSuperadmin } from "@/lib/require-user";

export default async function ProfileAppVersionPage() {
  await requireSuperadmin();
  const groups = await prismaAppVersionRepo.listGroups();
  // Ensure public exists even on fresh DBs before first check.
  if (!groups.some((g) => g.key === "public")) {
    await prismaAppVersionRepo.ensureDefaultGroup();
  }
  const [items, deepLinks] = await Promise.all([
    prismaAppVersionRepo.listGroups(),
    getDeepLinkConfig(),
  ]);

  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">App version</h1>
      <p className="mt-1 text-sm text-secondary">
        Cohorts, public APK/IPA, gate copy, GitHub source link, and deep-link
        association files.
      </p>
      <div className="mt-8">
        <AppVersionCms initialGroups={items} initialDeepLinks={deepLinks} />
      </div>
    </div>
  );
}
