import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { getSessionUser } from "@/lib/auth/session";
import { isGoogleAuthEnabled, isSupabaseConfigured } from "@/lib/env";
import { routes, safeNextPath } from "@/lib/routes";
import { site } from "@/lib/site";
import { LoginForm } from "./login-form";

export const metadata: Metadata = {
  title: "Sign in",
  description: `Sign in to ${site.name} to save trips, write reviews and share your travel stories.`,
  robots: { index: false, follow: false },
};

/** Messages for ?error= values set by the auth callback routes. */
const CALLBACK_ERRORS: Record<string, string> = {
  link: "That sign-in link is invalid or has expired. Enter your email to get a new code.",
  oauth: "Google sign-in didn't complete. Please try again or use your email instead.",
};

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <div className="container-page max-w-md py-12 sm:py-16">
      <h1 className="text-3xl font-bold">Sign in</h1>
      <p className="mt-2 text-muted-foreground">
        Save itineraries, write reviews and share your stories. New here? Signing in creates your account.
      </p>
      <div className="mt-8">
        {isSupabaseConfigured ? (
          <Suspense fallback={<FormSkeleton />}>
            <LoginFormLoader searchParams={searchParams} />
          </Suspense>
        ) : (
          <p role="status" className="rounded-lg border border-warning/40 bg-warning/10 p-4 text-sm text-ink">
            Sign-in isn&apos;t set up on this deployment yet.
          </p>
        )}
      </div>
    </div>
  );
}

async function LoginFormLoader({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const params = await searchParams;
  const next = safeNextPath(params.next, routes.account);
  // Already signed in: go straight on.
  if (await getSessionUser()) redirect(next);
  const errorKey = typeof params.error === "string" ? params.error : undefined;
  return (
    <LoginForm next={next} googleEnabled={isGoogleAuthEnabled} initialError={errorKey ? CALLBACK_ERRORS[errorKey] : undefined} />
  );
}

function FormSkeleton() {
  return (
    <div className="space-y-3" role="status">
      <span className="sr-only">Loading the sign-in form…</span>
      <Skeleton className="h-4 w-24" />
      <Skeleton className="h-11 w-full" />
      <Skeleton className="h-11 w-full" />
    </div>
  );
}
