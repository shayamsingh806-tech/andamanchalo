"use client";

import { useEffect, useState } from "react";
import { isSupabaseConfigured } from "@/lib/env";
import { getBrowserSupabase } from "@/lib/supabase/browser";

/**
 * The signed-in user's id in the browser: undefined while loading, null when
 * signed out. Display only (static pages stay static); every server action
 * checks the session again.
 */
export function useSessionUserId(): string | null | undefined {
  // Without Supabase nobody can be signed in (same answer on server and client).
  const [userId, setUserId] = useState<string | null | undefined>(isSupabaseConfigured ? undefined : null);
  useEffect(() => {
    const supabase = getBrowserSupabase();
    if (!supabase) return;
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (active) setUserId(data.session?.user.id ?? null);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) setUserId(session?.user.id ?? null);
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);
  return userId;
}

/** Login link that brings the visitor back to this page afterwards. */
export function loginHref(next: string): string {
  return `/login?next=${encodeURIComponent(next)}`;
}

/**
 * The current path and query, read at click/render time in the browser.
 * (usePathname would force a Suspense boundary on pages with dynamic params.)
 */
export function currentPath(): string {
  return typeof window === "undefined" ? "/" : `${window.location.pathname}${window.location.search}`;
}
