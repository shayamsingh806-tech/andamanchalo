"use client";

import { ErrorView } from "@/components/layout/error-view";

/** Errors outside the public site's layout (admin, API-adjacent pages). */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  return <ErrorView error={error} retry={retry} />;
}
