"use client";

import { Send } from "lucide-react";
import { useState } from "react";
import { BusyButton } from "./busy-button";

/**
 * Hands the sticker itself to the phone's share sheet. Where a browser can't
 * share files it shares the link, and where it can't share at all it opens
 * WhatsApp with the link.
 */
export function SendButton({
  mediaUrl,
  pageUrl,
  title,
}: {
  mediaUrl: string;
  pageUrl: string;
  title: string;
}) {
  const [busy, setBusy] = useState(false);

  async function send() {
    setBusy(true);
    try {
      if (!navigator.share) {
        window.open(
          `https://wa.me/?text=${encodeURIComponent(pageUrl)}`,
          "_blank",
          "noopener,noreferrer",
        );
        return;
      }
      const blob = await fetch(mediaUrl)
        .then((r) => (r.ok ? r.blob() : null))
        .catch(() => null);
      const file = blob
        ? new File([blob], `sticker.${blob.type.split("/")[1] ?? "png"}`, {
            type: blob.type,
          })
        : null;
      if (file && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] });
      } else {
        await navigator.share({ title, url: pageUrl });
      }
    } catch {
      // Closing the share sheet rejects too. Nothing to report.
    } finally {
      setBusy(false);
    }
  }

  return (
    <BusyButton
      type="button"
      busy={busy}
      onClick={() => void send()}
      className="btn btn-accent min-w-40"
    >
      <Send className="h-4 w-4" strokeWidth={1.75} aria-hidden />
      Send
    </BusyButton>
  );
}
