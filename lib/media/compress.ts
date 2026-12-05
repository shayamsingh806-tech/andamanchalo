/*
 * Browser-side photo preparation before upload: decode, apply the camera's
 * orientation, scale the long edge down to 2048 px and re-encode as WebP
 * (JPEG where the browser can't encode WebP). Drawing to a canvas and
 * re-encoding drops every metadata block, including EXIF GPS, so the
 * location of the traveller's camera never leaves their device. The server
 * re-encodes again on publish, in case this step was bypassed.
 */

export const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
export const ACCEPTED_PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];
const MAX_EDGE = 2048;

export interface PreparedPhoto {
  blob: Blob;
  width: number;
  height: number;
  extension: "webp" | "jpg";
}

/** Fit (w, h) inside a max edge, keeping the aspect ratio. */
export function fitWithin(width: number, height: number, maxEdge = MAX_EDGE): { width: number; height: number } {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

export async function preparePhoto(file: File): Promise<PreparedPhoto> {
  if (file.size > 40 * 1024 * 1024) throw new Error("This photo is too large. Please choose one under 40 MB.");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("This photo couldn't be read. Try a JPEG or PNG (some browsers can't open HEIC photos).");
  }
  const size = fitWithin(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Your browser couldn't process this photo.");
  ctx.drawImage(bitmap, 0, 0, size.width, size.height);
  bitmap.close();

  let blob = await toBlob(canvas, "image/webp", 0.82);
  let extension: PreparedPhoto["extension"] = "webp";
  if (!blob || blob.type !== "image/webp") {
    blob = await toBlob(canvas, "image/jpeg", 0.85);
    extension = "jpg";
  }
  if (!blob) throw new Error("Your browser couldn't process this photo.");
  if (blob.size > MAX_PHOTO_BYTES) throw new Error("This photo is still too large after compression.");
  return { blob, width: size.width, height: size.height, extension };
}
