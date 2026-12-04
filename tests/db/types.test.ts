import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { generateTypes, TYPES_FILE } from "../../scripts/gen-db-types.mjs";

it("lib/supabase/database.types.ts matches the migrations (run `npm run db:types`)", async () => {
  expect(readFileSync(TYPES_FILE, "utf8")).toBe(await generateTypes());
});
