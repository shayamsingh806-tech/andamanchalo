"use client";

import { ErrorView } from "@/components/layout/error-view";

/*
 * Errors on public pages. Living inside app/(site), it renders within the
 * site layout, so visitors keep the header, search and footer.
 */
export default function SiteError({ error, retry }: { error: unknown; retry: () => void }) {
  return <ErrorView error={error} retry={retry} />;
}
