import { put } from "@vercel/blob";

// Receipt image storage on Vercel Blob (ARCHITECTURE.md §2, §7). The upload
// pipeline carried over from the reference app's photo storage, repurposed for
// receipts. Access is public-URL for v1 (see §16.6 for the retention/privacy
// decision to revisit).

export async function uploadReceiptImage(
  file: File,
): Promise<{ url: string; contentType: string }> {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    throw new Error("BLOB_READ_WRITE_TOKEN is not set");
  }
  const contentType = file.type || "application/octet-stream";
  const blob = await put(`receipts/${crypto.randomUUID()}`, file, {
    access: "public",
    contentType,
    token: process.env.BLOB_READ_WRITE_TOKEN,
  });
  return { url: blob.url, contentType };
}

/** Uploads a generated export file (§8) and returns its public URL. */
export async function uploadExportFile(
  filename: string,
  body: Buffer,
  contentType: string,
): Promise<string> {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    throw new Error("BLOB_READ_WRITE_TOKEN is not set");
  }
  const blob = await put(`exports/${crypto.randomUUID()}/${filename}`, body, {
    access: "public",
    contentType,
    token: process.env.BLOB_READ_WRITE_TOKEN,
  });
  return blob.url;
}
