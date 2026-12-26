"use client";

import { useState } from "react";
import { LiquidTabs } from "./liquid-tabs";
import { PageTitle } from "./page-title";
import { StickerCreateForm, type CategoryOption } from "./sticker-create-form";
import { LibraryCreateForm } from "./library-create-form";

const KINDS = [
  { key: "sticker", label: "Sticker" },
  { key: "poster", label: "Poster" },
  { key: "clip", label: "Clip" },
  { key: "post", label: "Post" },
] as const;

export function UploadPicker({ categories }: { categories: CategoryOption[] }) {
  const [kind, setKind] = useState<(typeof KINDS)[number]["key"]>("sticker");
  const [editing, setEditing] = useState(false);

  return (
    <div>
      {editing ? null : (
        <div className="mx-auto max-w-7xl px-5 pt-6 sm:px-8">
          <PageTitle title="Create" lead="Pick a type. The choice stays with the item." />
          <LiquidTabs
            id="upload-kind"
            label="Type"
            active={kind}
            tabs={[...KINDS]}
            onSelect={(k) => {
              setKind(k as typeof kind);
              setEditing(false);
            }}
          />
        </div>
      )}
      {kind === "sticker" ? (
        <StickerCreateForm
          categories={categories}
          onEditingChange={setEditing}
        />
      ) : (
        <LibraryCreateForm kind={kind} categories={categories} />
      )}
    </div>
  );
}
