"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    // Server errors are logged on the server; this covers client-side failures.
    console.error(error);
  }, [error]);

  return (
    <div className="container-page max-w-2xl py-20" role="alert">
      <h1 className="text-3xl font-bold">Something went wrong</h1>
      <p className="mt-3 text-muted-foreground">
        Sorry, this page didn&apos;t load properly. Please try again. If it keeps happening, come back in a few minutes.
      </p>
      <div className="mt-6 flex gap-3">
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
