/**
 * Pulls complete elements of one top-level array (e.g. "days") out of a JSON
 * document while it is still streaming in, so each generated day can be
 * shown the moment its closing brace arrives.
 *
 * It tracks only nesting depth, strings and escapes; each element is handed
 * to JSON.parse once complete, and the caller validates it with zod.
 */
export class JsonArrayStreamer {
  private text = "";
  private pos = 0;
  private depth = 0;
  private inString = false;
  private escaped = false;
  private stringStart = -1;
  private lastKey: string | null = null;
  private pendingKey: string | null = null;
  private arrayDepth = -1;
  private elementStart = -1;
  private done = false;

  constructor(private readonly key: string) {}

  /** Feed more text; returns the elements completed by it. */
  push(chunk: string): unknown[] {
    this.text += chunk;
    const out: unknown[] = [];
    for (; this.pos < this.text.length; this.pos++) {
      const ch = this.text[this.pos]!;
      if (this.inString) {
        if (this.escaped) this.escaped = false;
        else if (ch === "\\") this.escaped = true;
        else if (ch === '"') {
          this.inString = false;
          if (this.depth === 1 && this.arrayDepth === -1) {
            try {
              this.lastKey = JSON.parse(this.text.slice(this.stringStart, this.pos + 1)) as string;
            } catch {
              this.lastKey = null;
            }
          }
        }
        continue;
      }
      if (this.done) continue;
      switch (ch) {
        case '"':
          this.inString = true;
          this.stringStart = this.pos;
          break;
        case ":":
          if (this.depth === 1) this.pendingKey = this.lastKey;
          break;
        case ",":
          if (this.depth === 1) this.pendingKey = null;
          break;
        case "{":
        case "[":
          if (ch === "[" && this.depth === 1 && this.arrayDepth === -1 && this.pendingKey === this.key) {
            this.arrayDepth = 2;
          } else if (this.arrayDepth !== -1 && this.depth === this.arrayDepth && this.elementStart === -1) {
            this.elementStart = this.pos;
          }
          this.depth += 1;
          break;
        case "}":
        case "]":
          this.depth -= 1;
          if (this.arrayDepth !== -1 && this.depth === this.arrayDepth && this.elementStart !== -1) {
            try {
              out.push(JSON.parse(this.text.slice(this.elementStart, this.pos + 1)));
            } catch {
              // A malformed element is skipped; the final document check catches it.
            }
            this.elementStart = -1;
          } else if (this.arrayDepth !== -1 && this.depth === this.arrayDepth - 1) {
            this.done = true; // the array closed
          }
          break;
      }
    }
    return out;
  }
}
