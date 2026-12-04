import { ImageResponse } from "next/og";
import { BrandMark } from "@/lib/seo/og";

/**
 * /logo.png: the organisation logo named in structured data (Organization and
 * article publisher). Google asks for a raster image at least 112 px wide, so
 * this draws the brand mark at 512 x 512. Prerendered at build time.
 */
export function GET() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#ffffff",
      }}
    >
      <BrandMark size={448} />
    </div>,
    { width: 512, height: 512 },
  );
}
