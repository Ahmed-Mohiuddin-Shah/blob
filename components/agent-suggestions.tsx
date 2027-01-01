"use client";

import { useState } from "react";
import { BusyButton } from "@/components/busy-button";
import type { ActionItem, ProposedAction } from "@/lib/search/agent-types";

async function send(url: string, method: string, body: unknown) {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    slug?: string;
  };
  if (!res.ok) throw new Error(data.error || `Failed (${res.status})`);
  return data;
}

const ref = ({ subjectType, subjectId }: ActionItem) => ({
  subjectType,
  subjectId,
});

/** Carry out a confirmed suggestion through the normal, permission-checked APIs. */
async function confirm(action: ProposedAction): Promise<void> {
  let items = action.items;
  let url = "/api/favourites";
  if (action.type === "add_to_collection") {
    url = `/api/collections/${action.collection.slug}/stickers`;
  } else if (action.type === "create_collection") {
    const created = await send("/api/collections", "POST", {
      name: action.name,
      ...ref(items[0]!),
    });
    url = `/api/collections/${created.slug}/stickers`;
    items = items.slice(1);
  }
  const method = action.type === "favourite" ? "PUT" : "POST";
  let failed = 0;
  let reason = "";
  for (const item of items) {
    try {
      await send(url, method, ref(item));
    } catch (e) {
      failed += 1;
      reason = e instanceof Error ? e.message : "";
    }
  }
  if (failed) {
    throw new Error(`${failed} of ${action.items.length} not saved. ${reason}`);
  }
}

function label(action: ProposedAction): string {
  const n = action.items.length;
  const count = `${n} item${n === 1 ? "" : "s"}`;
  if (action.type === "favourite") return `Favourite ${count}`;
  if (action.type === "add_to_collection") {
    return `Add ${count} to “${action.collection.name}”`;
  }
  return `Create “${action.name}” with ${count}`;
}

function Suggestion({ action }: { action: ProposedAction }) {
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState("");

  return (
    <li>
      <p className="text-xs text-secondary">
        {action.items.map((i) => i.title).join(", ")}
      </p>
      {action.type === "create_collection" ? (
        <p className="mt-1 text-xs text-secondary">
          Collections are public and can&apos;t be deleted.
        </p>
      ) : null}
      {state === "done" ? (
        <p className="mt-2 text-sm font-semibold">{label(action)}: done</p>
      ) : (
        <BusyButton
          type="button"
          busy={state === "busy"}
          // A second click after a partial failure would create it twice.
          disabled={
            state === "busy" || (Boolean(error) && action.type === "create_collection")
          }
          className="btn btn-quiet mt-2"
          onClick={() => {
            setState("busy");
            setError("");
            confirm(action).then(
              () => setState("done"),
              (e: unknown) => {
                setError(e instanceof Error ? e.message : "Could not save");
                setState("idle");
              },
            );
          }}
        >
          {label(action)}
        </BusyButton>
      )}
      {error ? <p className="mt-1 text-sm text-danger">{error}</p> : null}
    </li>
  );
}

function CatFace() {
  return (
    <svg viewBox="0 0 32 32" className="size-7 shrink-0" aria-hidden>
      <path
        d="M5 4.5c0-1.2 1.4-1.8 2.3-1L12 7.6a14 14 0 0 1 8 0l4.7-4.1c.9-.8 2.3-.2 2.3 1V17c0 6-4.9 10.5-11 10.5S5 23 5 17Z"
        fill="#fdaf26"
      />
      <path d="M7.5 7v4.5L11 9.2ZM24.5 7v4.5L21 9.2Z" fill="#ff8fb5" />
      <circle cx="11.5" cy="16" r="1.9" fill="#1a1a1a" />
      <circle cx="20.5" cy="16" r="1.9" fill="#1a1a1a" />
      <circle cx="12.2" cy="15.3" r=".6" fill="#fff" />
      <circle cx="21.2" cy="15.3" r=".6" fill="#fff" />
      <ellipse cx="8.8" cy="19.5" rx="1.7" ry="1" fill="#ff8fb5" />
      <ellipse cx="23.2" cy="19.5" rx="1.7" ry="1" fill="#ff8fb5" />
      <path d="M14.8 18.6h2.4L16 20Z" fill="#ff2e7a" />
      <path
        d="M16 20c0 2.2-3 2.4-3.4.6M16 20c0 2.2 3 2.4 3.4.6"
        fill="none"
        stroke="#1a1a1a"
        strokeWidth="1"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Fixed wording: the agent decides when to show it, never what it says. */
function SupportNote({ onShowCats }: { onShowCats?: () => void }) {
  return (
    <>
      <p className="text-foreground">
        If you or someone you know is having a hard time, you don&apos;t have to
        handle it alone. You can find a free helpline in your country at{" "}
        <a
          href="https://findahelpline.com"
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold underline"
        >
          findahelpline.com
        </a>
        . If anyone is in danger right now, call your local emergency number.
      </p>
      {onShowCats ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-foreground">
            Would some cute cats help for a moment?
          </p>
          <button
            type="button"
            className="btn bg-background inline-flex items-center gap-2"
            onClick={onShowCats}
          >
            <CatFace />
            Yes, show me cats
          </button>
        </div>
      ) : null}
    </>
  );
}

/** The agent's short answer and the actions it suggests. Model text is plain text. */
export function AgentSuggestions({
  message,
  actions,
  supportNote,
  onShowCats,
}: {
  message: string;
  actions: ProposedAction[];
  supportNote: boolean;
  /** Leave out to hide the cat button. */
  onShowCats?: () => void;
}) {
  if (!message && !actions.length && !supportNote) return null;
  return (
    <div
      className="mt-4 space-y-3 rounded-[24px] bg-surface px-4 py-3"
      aria-live="polite"
    >
      {message ? <p className="text-foreground">{message}</p> : null}
      {supportNote ? <SupportNote onShowCats={onShowCats} /> : null}
      {actions.length ? (
        <ul className="space-y-4">
          {actions.map((a, i) => (
            <Suggestion key={`${i}-${label(a)}`} action={a} />
          ))}
        </ul>
      ) : null}
    </div>
  );
}
