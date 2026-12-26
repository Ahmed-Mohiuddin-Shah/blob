"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BusyButton } from "./busy-button";

export type LibraryModerationItem = {
  id: string;
  kind: "poster" | "clip" | "post";
  title: string;
  href: string;
  thumbUrl: string | null;
  author: string;
  status: string;
  processingStatus: string;
};

export function LibraryModerationList({
  items,
  canModerate,
}: {
  items: LibraryModerationItem[];
  canModerate: boolean;
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  if (!items.length) return null;

  async function act(item: LibraryModerationItem, action: string) {
    setBusyId(item.id);
    try {
      const res = await fetch(`/api/${item.kind}s/${item.id}/${action}`, {
        method: "POST",
        headers: action === "request-edit" ? { "Content-Type": "application/json" } : undefined,
        body: action === "request-edit" ? JSON.stringify({ note: "Please revise" }) : undefined,
      });
      if (!res.ok) throw new Error("Failed");
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <ul className="mt-8 space-y-4">
      {items.map((item) => (
        <li
          key={`${item.kind}-${item.id}`}
          className="flex flex-wrap items-center gap-4 rounded-card bg-surface p-4"
        >
          {item.thumbUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.thumbUrl} alt="" className="h-16 w-16 rounded-media object-contain" />
          ) : null}
          <div className="min-w-0 flex-1">
            <Link href={item.href} className="font-medium hover:text-pink-text">
              {item.title}
            </Link>
            <p className="text-xs text-secondary">
              {item.kind} · {item.author} · {item.status} · {item.processingStatus}
            </p>
          </div>
          {canModerate ? (
            <div className="flex flex-wrap gap-2">
              <BusyButton
                busy={busyId === item.id}
                className="btn btn-accent"
                onClick={() => void act(item, "approve")}
              >
                Approve
              </BusyButton>
              <BusyButton
                busy={busyId === item.id}
                className="btn btn-quiet"
                onClick={() => void act(item, "reject")}
              >
                Reject
              </BusyButton>
            </div>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
