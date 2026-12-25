"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { LogoInner } from "@/components/logo";
import { MetaBalls } from "@/components/meta-balls";
import { BusyButton } from "@/components/busy-button";
import { signInUrl } from "@/lib/auth-urls";

function SignInContent() {
  const searchParams = useSearchParams();
  const error = searchParams.get("error");
  const callbackUrl = searchParams.get("callbackUrl") ?? "/profile";
  const href = signInUrl({ redirectTo: callbackUrl });
  const [busy, setBusy] = useState(false);

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-14rem)] max-w-md flex-col items-center justify-center px-5 py-10 text-center">
      <div className="relative flex h-80 w-full items-center justify-center sm:h-96">
        <MetaBalls core={0.74} />
        <LogoInner className="relative w-48 sm:w-56" />
      </div>
      <h1 className="section-title mt-6">Sign in</h1>
      <p className="mt-2 text-sm text-secondary">
        {error
          ? "Something went wrong. Try signing in again."
          : "Continue with your Zitadel account"}
      </p>

      <BusyButton
        type="button"
        busy={busy}
        onClick={() => {
          setBusy(true);
          window.location.assign(href);
        }}
        className="btn btn-solid mt-8 w-full"
      >
        Sign in with Zitadel
      </BusyButton>

      <Link
        href="/"
        className="mt-6 text-sm text-secondary transition-colors hover:text-foreground"
      >
        Back to home
      </Link>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <p className="p-8 text-center text-sm text-secondary">Loading…</p>
      }
    >
      <SignInContent />
    </Suspense>
  );
}
