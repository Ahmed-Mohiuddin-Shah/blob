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

/** Fixed wording: the agent decides when to show it, never what it says. */
function SupportNote() {
  return (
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
  );
}

/** The agent's short answer and the actions it suggests. Model text is plain text. */
export function AgentSuggestions({
  message,
  actions,
  supportNote,
}: {
  message: string;
  actions: ProposedAction[];
  supportNote: boolean;
}) {
  if (!message && !actions.length && !supportNote) return null;
  return (
    <div
      className="mt-4 space-y-3 rounded-[24px] bg-surface px-4 py-3"
      aria-live="polite"
    >
      {message ? <p className="text-foreground">{message}</p> : null}
      {supportNote ? <SupportNote /> : null}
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
