import "server-only";

import sharp from "sharp";

/** A tiny WebP data URL shown while the real image loads (fits media.blur_data_url's 4000-char limit). */
export async function blurPlaceholder(input: Buffer): Promise<string | null> {
  const tiny = await sharp(input, { failOn: "error", limitInputPixels: 80_000_000 })
    .rotate()
    .resize(16, 16, { fit: "inside" })
    .webp({ quality: 40 })
    .toBuffer();
  const url = `data:image/webp;base64,${tiny.toString("base64")}`;
  return url.length <= 4000 ? url : null;
}
