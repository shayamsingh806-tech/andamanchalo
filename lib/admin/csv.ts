/**
 * CSV for spreadsheet apps. Cells that start with =, +, -, @, tab or
 * carriage return are prefixed with an apostrophe, so a value typed into a
 * public form can never run as a spreadsheet formula ("CSV injection").
 */
export function csvCell(value: unknown): string {
  if (value == null) return "";
  let text = typeof value === "string" ? value : typeof value === "object" ? JSON.stringify(value) : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** RFC 4180 lines with a header row; a BOM so Excel reads UTF-8 names correctly. */
export function toCsv(headers: readonly string[], rows: ReadonlyArray<readonly unknown[]>): string {
  return `\uFEFF${[headers, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n")}\r\n`;
}
