/*
 * Minimal types for the two untyped packages behind `npm run check:schema`
 * (scripts/check-schema.mts). Only what that script uses.
 */
declare module "@marbec/web-auto-extractor" {
  export interface ExtractedData {
    jsonld?: Record<string, unknown[]>;
    microdata?: Record<string, unknown[]>;
    rdfa?: Record<string, unknown[]>;
    errors?: unknown[];
  }
  export default class WebAutoExtractor {
    constructor(options?: { addLocation?: boolean; embedSource?: boolean | string[] });
    parse(html: string): ExtractedData;
  }
}

declare module "@adobe/structured-data-validator" {
  import type { ExtractedData } from "@marbec/web-auto-extractor";
  export default class Validator {
    constructor(schemaOrgJson?: unknown);
    debug: boolean;
    validate(data: ExtractedData): Promise<unknown[]>;
  }
}
