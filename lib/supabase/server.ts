import "server-only";

import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { isSupabaseConfigured, publicEnv } from "@/lib/env";
import type { Database } from "./database.types";

/**
 * Cookie-aware Supabase client for Server Components, Server Actions and
 * Route Handlers. Reading cookies makes the caller request-time, so only use
 * this inside a <Suspense> boundary or in dynamic routes (account, admin,
 * auth). Content pages must use `getStaticSupabase()` instead.
 *
 * A new client is created per request, as @supabase/ssr requires.
 */
export async function getServerSupabase(): Promise<SupabaseClient<Database> | null> {
  if (!isSupabaseConfigured) return null;
  const cookieStore = await cookies();
  // Creating the client starts an auth listener that loads the session in
  // the background and reads the clock (Date.now()) to check its expiry.
  // Under Cache Components that read must happen at request time, not while
  // Next.js prerenders the route with cookies, so mark the boundary first.
  // (During a request io() resolves at once.)
  await io();
  return createServerClient<Database>(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL!,
    publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            for (const { name, value, options } of cookiesToSet) {
              cookieStore.set(name, value, options);
            }
          } catch {
            // Server Components can't write cookies. That's fine: the proxy
            // refreshes sessions on /account, /admin and /auth routes, and
            // Server Actions / Route Handlers *can* write cookies.
          }
        },
      },
    },
  );
}
