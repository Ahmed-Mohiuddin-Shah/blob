"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ExportPayload } from "blob-editor/core";
import { maxDurationMsForKind, primaryMediaKind } from "@/lib/stickers";
import {
  exportForm,
  readJson,
  uploadExportAssets,
} from "@/lib/upload-assets-client";
import { prepareEditorImage } from "@/lib/prepare-editor-image";
import {
  BlobEditor,
  EditorShell,
  EDITOR_COLORS,
  EditorTitle,
  resolveStoredAsset,
  useSiteTheme,
} from "./editor-shell";
import { useLeaveGuard } from "./use-leave-guard";

export function StickerComposeForm({
  stickerId,
  title,
  detailHref,
  initialDocument,
}: {
  stickerId: string;
  title: string;
  detailHref: string;
  initialDocument: unknown;
}) {
  const router = useRouter();
  const theme = useSiteTheme();
  const [dirty, setDirty] = useState(false);
  const mayLeave = useLeaveGuard(dirty);

  /** A rejection is shown by the editor, which keeps the work open. */
  async function save(payload: ExportPayload) {
    const document = await uploadExportAssets(payload);
    const res = await fetch(`/api/stickers/${stickerId}/composition`, {
      method: "POST",
      body: exportForm(payload, document),
    });
    await readJson(res, "Saving failed. Try again.");
    router.replace("/profile/uploads");
    router.refresh();
  }

  return (
    <EditorShell>
      <BlobEditor
        layout="fill"
        {...EDITOR_COLORS}
        themeMode={theme}
        title={<EditorTitle>{title}</EditorTitle>}
        exportLabel="Save"
        document={initialDocument}
        resolveAsset={resolveStoredAsset}
        prepareAsset={prepareEditorImage}
        maxDurationMs={maxDurationMsForKind(primaryMediaKind(initialDocument))}
        onDirtyChange={setDirty}
        onCancel={() => {
          if (mayLeave()) router.replace(detailHref);
        }}
        onExport={save}
      />
    </EditorShell>
  );
}
