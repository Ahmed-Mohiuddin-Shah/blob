"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { BusyButton } from "./busy-button";

/** Superadmin-only: permanently remove sticker from library + search. */
export function StickerSuperadminPurge({ stickerId }: { stickerId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function purge() {
    const ok = window.confirm(
      "Permanently delete this sticker from the library and search? Already-baked sticker sheets/packs keep their pixels. This cannot be undone.",
    );
    if (!ok) return;

    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/stickers/${stickerId}`, { method: "DELETE" });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? "Delete failed");
        return;
      }
      router.replace("/stickers");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-6 rounded-[24px] border border-accent-orange/40 bg-surface p-4">
      <p className="text-xs font-bold uppercase tracking-[0.18em] text-accent-orange">
        Superadmin
      </p>
      <p className="mt-2 text-sm text-secondary">
        Remove from library, Glass derivatives, and Meilisearch. Print binaries
        that already include this sticker are left alone.
      </p>
      <div className="mt-3">
        <BusyButton
          type="button"
          busy={busy}
          onClick={() => void purge()}
          className="rounded-full border border-accent-orange bg-transparent px-5 py-2.5 text-sm font-semibold text-accent-orange hover:bg-accent-orange/10"
        >
          Delete from library
        </BusyButton>
      </div>
      {error ? (
        <p className="mt-2 text-sm text-accent-orange" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
