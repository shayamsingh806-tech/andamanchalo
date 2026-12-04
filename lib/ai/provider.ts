import "server-only";

import { features, serverEnv } from "@/lib/env.server";
import { anthropicProvider } from "./anthropic";
import { mockProvider } from "./mock";
import type { AiProvider } from "./types";

export type { AiProvider } from "./types";

/**
 * The configured AI provider, or null when AI is off (no ANTHROPIC_API_KEY
 * and AI_PROVIDER isn't "mock"). Every AI feature must work without it:
 * search falls back to keyword results, the answer card is hidden.
 */
export function getAiProvider(): AiProvider | null {
  if (!features.ai) return null;
  return serverEnv.AI_PROVIDER === "mock" ? mockProvider : anthropicProvider;
}
