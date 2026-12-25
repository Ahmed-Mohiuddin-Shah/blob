"use client";

import dynamic from "next/dynamic";
import { ArrowLeft } from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import "blob-editor/react/blob-editor.css";

/**
 * Full-height workspace under the site header. The footer and mobile browse bar step aside while
 * it is on the page (see `data-workspace` in globals.css).
 */
export function EditorShell({ children }: { children: ReactNode }) {
  return (
    <section data-workspace className="editor-shell">
      {children}
    </section>
  );
}

/** A form step in the same place as the editor, with the same top bar. */
export function EditorStep({
  title,
  onBack,
  backLabel,
  children,
}: {
  title: string;
  onBack?: () => void;
  backLabel?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex min-h-11 flex-none items-center gap-1">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            aria-label={backLabel}
            className="grid h-11 w-11 flex-none place-items-center rounded-full transition-colors hover:bg-badge"
          >
            <ArrowLeft className="h-5 w-5" strokeWidth={1.75} aria-hidden />
          </button>
        ) : null}
        <h1 className="min-w-0 flex-1 truncate px-1 text-base font-semibold">
          {title}
        </h1>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
    </div>
  );
}

/** Title for the editor's own top bar. */
export function EditorTitle({ children }: { children: ReactNode }) {
  return <h1 className="truncate text-base font-semibold">{children}</h1>;
}

function EditorSkeleton() {
  return (
    <div
      role="status"
      className="flex h-full flex-col items-center justify-center gap-5"
    >
      <div className="liquid-ring" aria-hidden>
        <span />
        <span />
        <span />
      </div>
      <p className="text-sm">Opening the editor…</p>
    </div>
  );
}

/** The site's accents, in the editor's own terms. */
export const EDITOR_COLORS = {
  primary: "#ff2e7a",
  onPrimary: "#250621",
  secondary: "#fdaf26",
  onSecondary: "#250621",
};

export const BlobEditor = dynamic(
  () => import("blob-editor/react").then((m) => m.BlobEditor),
  { ssr: false, loading: EditorSkeleton },
);

export const PrintLayout = dynamic(
  () => import("blob-editor/react").then((m) => m.PrintLayout),
  { ssr: false, loading: EditorSkeleton },
);

const subscribe = (onChange: () => void) => {
  const watcher = new MutationObserver(onChange);
  watcher.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class"],
  });
  return () => watcher.disconnect();
};

/** The theme the page is showing now, so the editor never starts in the other one. */
export function useSiteTheme(): "light" | "dark" {
  return useSyncExternalStore(
    subscribe,
    () =>
      document.documentElement.classList.contains("dark") ? "dark" : "light",
    () => "light",
  );
}

/** Shows a picture the editor just made; frees the previous one. */
export function useBlobUrl(): [string | null, (blob: Blob) => void] {
  const [url, setUrl] = useState<string | null>(null);
  const current = useRef<string | null>(null);
  const show = useCallback((blob: Blob) => {
    if (current.current) URL.revokeObjectURL(current.current);
    current.current = URL.createObjectURL(blob);
    setUrl(current.current);
  }, []);
  useEffect(
    () => () => {
      if (current.current) URL.revokeObjectURL(current.current);
    },
    [],
  );
  return [url, show];
}

/** Stored original behind an id in a saved design. */
export async function resolveStoredAsset(id: string): Promise<Blob | null> {
  if (!/^\d+$/.test(id)) return null;
  const res = await fetch(`/api/assets/${id}`);
  return res.ok ? res.blob() : null;
}
