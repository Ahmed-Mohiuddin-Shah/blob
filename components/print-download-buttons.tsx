"use client";

import { Download, Printer } from "lucide-react";
import { useState } from "react";
import { BusyButton } from "./busy-button";

type Props = {
  /** Entity id for proxy URLs */
  id: string;
  slug: string;
  kind: "sheets" | "packs";
  ready: boolean;
};

/** Downloads via app proxy — never call glass helpers in the browser (no GLASS_API_URL). */
export function PrintDownloadButtons({ id, slug, kind, ready }: Props) {
  const [busy, setBusy] = useState<"print" | null>(null);
  if (!ready) return null;

  const pngHref = `/api/${kind}/${id}/media/png`;
  const pdfHref = `/api/${kind}/${id}/media/pdf`;

  async function printPdf() {
    setBusy("print");
    try {
      const res = await fetch(pdfHref);
      if (!res.ok) throw new Error("fetch failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const w = window.open(url, "_blank");
      if (w) {
        w.addEventListener("load", () => {
          w.focus();
          w.print();
        });
      } else {
        const a = document.createElement("a");
        a.href = url;
        a.download = `${slug}.pdf`;
        a.click();
      }
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mt-6">
      <h2 className="text-sm font-semibold">Downloads</h2>
      <ul className="mt-3 flex flex-wrap gap-2">
        <li>
          <a
            href={pdfHref}
            download={`${slug}.pdf`}
            className="btn btn-quiet"
          >
            <Download className="h-4 w-4" strokeWidth={1.75} aria-hidden />
            PDF
          </a>
        </li>
        <li>
          <a
            href={pngHref}
            download={`${slug}.png`}
            className="btn btn-quiet"
          >
            <Download className="h-4 w-4" strokeWidth={1.75} aria-hidden />
            PNG
          </a>
        </li>
        <li>
          <BusyButton
            type="button"
            busy={busy === "print"}
            onClick={() => void printPdf()}
            className="btn btn-quiet"
          >
            <Printer className="h-4 w-4" strokeWidth={1.75} aria-hidden />
            Print
          </BusyButton>
        </li>
      </ul>
    </div>
  );
}
