import { Logo } from "../logo";
import { SignInButton } from "../auth-buttons";
import { BLOB_ROLE } from "@/lib/roles";

type Props = {
  user?: { displayName?: string | null; name?: string | null; role?: string | null } | null;
};

export function MemberCta({ user }: Props) {
  const displayName = user?.displayName || user?.name;

  return (
    <section className="mx-auto max-w-7xl px-5 pb-28 text-center sm:px-8">
      <Logo className="mx-auto" />
      {user ? (
        <>
          <h2 className="section-title mt-5 !normal-case">You’re in, {displayName}.</h2>
          <p className="mx-auto mt-4 max-w-xl text-base leading-7 text-secondary">
            {user.role === BLOB_ROLE.user
              ? "Browse, search, and save stickers. An admin can promote you to member when you’re ready to upload."
              : "Contribute stickers, build packs, and keep the library sticky."}
          </p>
        </>
      ) : (
        <>
          <h2 className="section-title mx-auto mt-5 max-w-3xl">
            Have something worth sticking around for?
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-base leading-7 text-secondary">
            Sign in with your Zitadel account to join BLOB. New members are
            approved manually before they can upload.
          </p>
          <SignInButton className="mt-8" />
        </>
      )}
    </section>
  );
}
