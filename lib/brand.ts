/**
 * Brand mark and colours as plain values, for places that cannot use the CSS
 * theme: generated images (next/og) and the /logo.png route. They match the
 * tokens in app/globals.css; change both together.
 */
export const brandColors = {
  lagoon: "#0e7c86",
  lagoon700: "#0a5f67",
  lagoon50: "#e7f4f5",
  coral: "#f26b4f",
  coral50: "#fdeee9",
  sand: "#f7f3ec",
} as const;

/** The logo: a sun over two waves, drawn on a 32 x 32 grid. */
export const brandMark = {
  viewBox: "0 0 32 32",
  sun: { cx: 16, cy: 12, r: 6 },
  waveTop: "M3 20c3.2 0 3.2-2.5 6.5-2.5S12.7 20 16 20s3.3-2.5 6.5-2.5S25.8 20 29 20",
  waveBottom: "M3 25.5c3.2 0 3.2-2.5 6.5-2.5s3.2 2.5 6.5 2.5 3.3-2.5 6.5-2.5 3.3 2.5 6.5 2.5",
  strokeWidth: 2.5,
} as const;
