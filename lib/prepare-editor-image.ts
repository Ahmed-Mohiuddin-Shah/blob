import { prepareSourceMedia } from "blob-editor/prepare";

/** Bring a picture added inside the editor under the upload limit. */
export async function prepareEditorImage(file: Blob): Promise<Blob> {
  const named =
    file instanceof File ? file : new File([file], "image", { type: file.type });
  return (await prepareSourceMedia(named)).file;
}
