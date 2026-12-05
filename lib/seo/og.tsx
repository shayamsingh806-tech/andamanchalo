/**
 * Share images (Open Graph / Twitter cards) drawn with next/og.
 *
 * Every page gets a branded 1200 x 630 card with its own title, generated at
 * build time beside the page. Editorial pages put their share photo (the
 * social image chosen in the admin SEO panel, else the hero image) behind
 * the text; everything else gets the plain brand gradient.
 *
 * next/og supports a subset of CSS (flexbox only; every element with more
 * than one child needs display: flex).
 */
import { ImageResponse } from "next/og";
import { brandColors as c, brandMark } from "@/lib/brand";
import { site } from "@/lib/site";
import { truncate } from "./metadata";

export const OG_SIZE = { width: 1200, height: 630 };
export const OG_CONTENT_TYPE = "image/png";

export interface OgCard {
  /** Small line above the title, e.g. "Travel guide". */
  eyebrow: string;
  title: string;
  /** JPEG data URL of the page's photo (see og-photo.ts), drawn behind the text. */
  photo?: string | null;
}

/** Used for the home page and whenever a page has no verified title to show. */
export const DEFAULT_CARD: OgCard = { eyebrow: "Andaman Islands trip planner", title: site.tagline };

/** The logo mark as plain SVG (next/og cannot read the CSS theme). */
export function BrandMark({ size }: { size: number }) {
  const stroke = { fill: "none", strokeWidth: brandMark.strokeWidth, strokeLinecap: "round" as const };
  return (
    <svg width={size} height={size} viewBox={brandMark.viewBox}>
      <circle {...brandMark.sun} fill={c.coral} />
      <path d={brandMark.waveTop} stroke={c.lagoon} {...stroke} />
      <path d={brandMark.waveBottom} stroke={c.lagoon700} {...stroke} />
    </svg>
  );
}

/** Shorter titles get bigger type; anything past three lines is cut at a word. */
function titleStyle(title: string) {
  if (title.length <= 32) return { fontSize: 84, max: 32 };
  if (title.length <= 60) return { fontSize: 70, max: 60 };
  return { fontSize: 58, max: 90 };
}

export function ogImage(card: OgCard | null): ImageResponse {
  const { eyebrow, title, photo } = card ?? DEFAULT_CARD;
  const { fontSize, max } = titleStyle(title);
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "64px 72px",
        color: "#ffffff",
        backgroundImage: `linear-gradient(135deg, ${c.lagoon} 0%, ${c.lagoon700} 100%)`,
        position: "relative",
      }}
    >
      {/* Drawn first, so the text paints on top; the scrim keeps it readable. */}
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element -- next/og draws plain <img>
        <img src={photo} alt="" width={OG_SIZE.width} height={OG_SIZE.height} style={{ position: "absolute", top: 0, left: 0, objectFit: "cover" }} />
      ) : null}
      {photo ? (
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: "100%",
            height: "100%",
            display: "flex",
            backgroundImage: "linear-gradient(180deg, rgba(6,38,48,0.62) 0%, rgba(6,38,48,0.3) 45%, rgba(6,38,48,0.88) 100%)",
          }}
        />
      ) : null}
      <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: 76,
            height: 76,
            borderRadius: 18,
            background: c.sand,
          }}
        >
          <BrandMark size={60} />
        </div>
        <div style={{ fontSize: 40 }}>{site.name}</div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <div style={{ fontSize: 28, letterSpacing: 2, textTransform: "uppercase", color: c.coral50 }}>
          {truncate(eyebrow, 60)}
        </div>
        <div style={{ fontSize, lineHeight: 1.1, maxWidth: 1040 }}>{truncate(title, max)}</div>
      </div>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ fontSize: 26, color: c.lagoon50 }}>{site.tagline}</div>
        <div style={{ width: 128, height: 8, borderRadius: 4, background: c.coral }} />
      </div>
    </div>,
    OG_SIZE,
  );
}
