import Link from "next/link";

export default async function AuthErrorPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;

  return (
    <div className="mx-auto flex min-h-[40vh] max-w-md flex-col items-center justify-center px-5 text-center">
      <h1 className="section-title">Sign-in error</h1>
      <p className="mt-2 text-sm text-secondary">
        {error ? `Error: ${error}` : "Authentication failed. Please try again."}
      </p>
      <Link
        href="/auth/login"
        className="btn btn-solid mt-8"
      >
        Try again
      </Link>
    </div>
  );
}
