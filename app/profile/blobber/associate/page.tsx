import { BlobberAssociateForm } from "@/components/blobber-associate-form";
import { BackLink } from "@/components/back-link";
import { requireSessionUser } from "@/lib/require-user";

export default async function ProfileBlobberAssociatePage() {
  await requireSessionUser();
  return (
    <div>
      <BackLink href="/profile/blobber" label="Blobber profile" />
      <h1 className="mt-4 section-title">
        Associate with a Blobber
      </h1>
      <div className="mt-8">
        <BlobberAssociateForm />
      </div>
    </div>
  );
}
