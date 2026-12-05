import "server-only";

import sharp from "sharp";
import { OG_SIZE } from "./og";

/**
 * A page's share photo (its social image, else its hero) as a JPEG data URL
 * cropped to the card. next/og can't draw WebP, which is what editors upload,
 * so the photo is converted here. Any failure gives the plain text card.
 * The URL always comes from our own media table, never from a request.
 */
export async function ogPhoto(url: string | null | undefined): Promise<string | null> {
  if (!url) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const jpeg = await sharp(Buffer.from(await res.arrayBuffer()))
      .resize(OG_SIZE.width, OG_SIZE.height, { fit: "cover" })
      .jpeg({ quality: 78 })
      .toBuffer();
    return `data:image/jpeg;base64,${jpeg.toString("base64")}`;
  } catch {
    return null;
  }
}
