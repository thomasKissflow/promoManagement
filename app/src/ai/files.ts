// Files for the model: the illustrative samples shipped in public/samples (fetched relative to the page, so they work
// under the Kissflow zip's relative base) and a photo from the phone, as base64 inline data.

/** Illustrative source documents by claim id (fictional, labelled on their face). */
export const SAMPLE_DOCUMENTS: Record<string, { path: string; mimeType: string; name: string }> = {
  "DN-PG-2291": { path: "samples/DN-PG-2291-illustrative.pdf", mimeType: "application/pdf", name: "DN-PG-2291 (illustrative sample)" }
};

/** The illustrative gondola-end image the photo check reads when no phone photo is taken. */
export const SAMPLE_SHELF = { path: "samples/shelf-al-barsha-illustrative.png", mimeType: "image/png" };

export function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export async function blobToInline(blob: Blob, fallbackType: string): Promise<{ mimeType: string; base64: string }> {
  return { mimeType: blob.type !== "" ? blob.type : fallbackType, base64: bytesToBase64(new Uint8Array(await blob.arrayBuffer())) };
}

export async function fetchInline(path: string, mimeType: string): Promise<{ mimeType: string; base64: string }> {
  const r = await fetch(path);
  if (!r.ok) throw new Error(`The sample ${path} could not be loaded (${r.status}).`);
  return blobToInline(await r.blob(), mimeType);
}
