"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { site } from "@/lib/site";

/*
 * The "something went wrong" view for error boundaries (app/error.tsx and
 * app/(site)/error.tsx). Error boundaries can't export metadata, so the tab
 * title is a React <title>. The heading takes focus so screen readers
 * announce the failure; error.digest (server errors) is shown as a
 * reference people can quote to support.
 */
export function ErrorView({ error, retry }: { error: unknown; retry: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const digest = error instanceof Error && "digest" in error && typeof error.digest === "string" ? error.digest : null;

  useEffect(() => {
    // Server errors are logged on the server; this covers client-side failures.
    console.error(error);
    heading.current?.focus();
  }, [error]);

  return (
    <div className="container-page max-w-2xl py-20">
      <title>{`Something went wrong | ${site.name}`}</title>
      <p className="text-sm font-semibold tracking-wide text-lagoon-700 uppercase">Error</p>
      <h1 ref={heading} tabIndex={-1} className="mt-2 text-3xl font-bold outline-none">
        Something went wrong
      </h1>
      <p className="mt-3 text-muted-foreground">
        Sorry, this page didn&apos;t load properly. Please try again. If it keeps happening, come back in a few minutes.
      </p>
      {digest ? <p className="mt-2 text-sm text-muted-foreground">Reference: {digest}</p> : null}
      <div className="mt-6 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => retry()}
          className="inline-flex h-11 items-center rounded-lg bg-primary px-5 font-semibold text-primary-foreground hover:bg-lagoon-700"
        >
          Try again
        </button>
        <Link href="/" className="inline-flex h-11 items-center rounded-lg border px-5 font-semibold hover:bg-muted">
          Home
        </Link>
      </div>
    </div>
  );
}
