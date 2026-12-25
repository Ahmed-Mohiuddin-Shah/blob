import Link from "next/link";

export default function LogoutSuccessPage() {
  return (
    <div className="mx-auto flex min-h-[40vh] max-w-md flex-col items-center justify-center px-5 text-center">
      <h1 className="section-title">Signed out</h1>
      <p className="mt-2 text-sm text-secondary">
        You have been signed out of BLOB and Zitadel.
      </p>
      <Link
        href="/"
        className="btn btn-solid mt-8"
      >
        Back to home
      </Link>
    </div>
  );
}
