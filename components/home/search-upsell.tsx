"use client";

import { Camera, Search, Sparkles, Wand2 } from "lucide-react";
import { SignInButton } from "@/components/auth-buttons";
import { blobShape } from "@/lib/blob-shape";
import { BLOB_ROLE } from "@/lib/roles";

type Props = {
  user?: {
    displayName?: string | null;
    name?: string | null;
    role?: string | null;
  } | null;
};

const FEATURES = [
  {
    icon: Search,
    title: "Semantic",
    body: "Meaning-aware search beyond exact keywords.",
    tier: "user",
  },
  {
    icon: Wand2,
    title: "Hybrid",
    body: "Keywords + embeddings for sharper ranking.",
    tier: "member",
  },
  {
    icon: Camera,
    title: "Image",
    body: "Drop or paste a pic — find lookalikes.",
    tier: "member",
  },
  {
    icon: Sparkles,
    title: "Agent",
    body: "An agent plans the query, then runs it.",
    tier: "member",
  },
] as const;

export function SearchUpsell({ user }: Props) {
  const isGuest = !user;
  const isSpectator = user?.role === BLOB_ROLE.user;

  if (!isGuest && !isSpectator) return null;

  return (
    <section className="mx-auto max-w-7xl px-5 pb-28 sm:px-8">
      <div className="grid gap-10 lg:grid-cols-[1fr_1.2fr] lg:gap-16">
        <div>
          <h2 className="section-title">
            {isGuest
              ? "register for smarter search"
              : "go member for the full toolkit"}
          </h2>
          <p className="mt-4 max-w-md text-base leading-7 text-secondary">
            {isGuest
              ? "Guests get keyword search. Create an account for semantic search — members unlock hybrid, image, and agent."
              : "You’re signed in with keyword + semantic. Ask an admin for member to unlock hybrid, image, and agent search."}
          </p>
          {isGuest ? <SignInButton className="mt-7" /> : null}
        </div>
        <ul className="grid gap-x-8 gap-y-7 sm:grid-cols-2">
          {FEATURES.map((f) => {
            const Icon = f.icon;
            return (
              <li key={f.title} className="flex gap-4">
                <span
                  className={`flex h-14 w-14 shrink-0 items-center justify-center bg-surface ${blobShape(f.title)}`}
                >
                  <Icon className="h-5 w-5" strokeWidth={1.75} aria-hidden />
                </span>
                <div>
                  <p className="font-semibold">
                    {f.title}
                    {f.tier === "member" || isGuest ? (
                      <span className="ml-2 text-sm font-normal text-pink-text">
                        {f.tier === "member" ? "member" : "account"}
                      </span>
                    ) : null}
                  </p>
                  <p className="mt-0.5 text-sm leading-6 text-secondary">{f.body}</p>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
