"use client";

import { useState } from "react";
import { BusyButton } from "./busy-button";
import { signInUrl } from "@/lib/auth-urls";

export function SignInButton({ className = "" }: { className?: string }) {
  const [busy, setBusy] = useState(false);

  return (
    <BusyButton
      type="button"
      busy={busy}
      onClick={() => {
        setBusy(true);
        window.location.assign(signInUrl());
      }}
      className={`rounded-full bg-foreground px-5 py-2.5 text-sm font-semibold text-background transition-transform duration-200 hover:scale-105 ${className}`}
    >
      Log in
    </BusyButton>
  );
}

export function SignOutButton({ className = "" }: { className?: string }) {
  return (
    <form action="/api/auth/logout" method="POST">
      <BusyButton
        type="submit"
        className={`min-h-11 rounded-full px-4 text-sm font-semibold text-pink-text transition-colors hover:text-pink-text ${className}`}
      >
        Log out
      </BusyButton>
    </form>
  );
}

export function SignOutTextButton() {
  return (
    <form action="/api/auth/logout" method="POST">
      <BusyButton
        type="submit"
        className="min-h-11 rounded-full px-5 text-sm font-semibold text-pink-text transition-colors hover:text-pink-text"
      >
        Log out
      </BusyButton>
    </form>
  );
}
