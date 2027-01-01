"use client";

import { startTransition, useActionState } from "react";
import {
  applySupportNoteAction,
  type PromptApplyState,
} from "@/app/actions/admin-prompts";
import { BusyButton } from "./busy-button";

const initialState: PromptApplyState = {};

/** Superadmin: what the page shows under the agent's support note. */
export function SupportNoteSetting({ initial }: { initial: boolean }) {
  const [state, action, pending] = useActionState(
    applySupportNoteAction,
    initialState,
  );

  return (
    <section className="rounded-card bg-surface p-6 sm:p-8">
      <h2 className="mt-1 text-3xl font-light tracking-tight">Support note</h2>
      <p className="mt-1 text-sm text-secondary">
        When someone seems to be struggling, the agent shows a note with a
        helpline link and a cute cats button.
      </p>
      <form
        className="mt-4"
        // Not action={…}: React then resets the form and the box shows its old value.
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          startTransition(() => action(data));
        }}
      >
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            name="showResults"
            value="1"
            defaultChecked={initial}
          />
          Show search results under the note
        </label>
        <p className="mt-1 text-xs text-secondary">
          Off: only the note and the cats button are shown.
        </p>
        <BusyButton type="submit" busy={pending} className="btn btn-accent mt-4">
          Save
        </BusyButton>
        {state.ok ? (
          <span className="ml-3 text-sm text-secondary">Saved.</span>
        ) : null}
        {state.error ? (
          <p className="mt-2 text-sm text-danger">{state.error}</p>
        ) : null}
      </form>
    </section>
  );
}
