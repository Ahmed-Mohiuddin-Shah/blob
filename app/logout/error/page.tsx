import Link from "next/link";

export default async function LogoutErrorPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  const { reason } = await searchParams;

  return (
    <div className="mx-auto flex min-h-[40vh] max-w-md flex-col items-center justify-center px-5 text-center">
      <h1 className="section-title">Logout error</h1>
      <p className="mt-2 text-sm text-secondary">
        {reason ?? "Something went wrong while signing out."}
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
