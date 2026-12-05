"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { BookOpenIcon, LogOutIcon, MapIcon, ShieldIcon, StarIcon, UserIcon } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import { routes } from "@/lib/routes";

type AccountState =
  | { status: "loading" }
  | { status: "signed-out" }
  | { status: "signed-in"; name: string; email: string; isStaff: boolean };

const STAFF_ROLES = new Set(["admin", "editor", "moderator"]);

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return (parts.length > 1 ? parts[0]![0]! + parts[1]![0]! : (parts[0] ?? "?").slice(0, 2)).toUpperCase();
}

function SignInLink() {
  return (
    <Link
      href={routes.login}
      className="inline-flex size-11 shrink-0 items-center justify-center gap-1.5 rounded-lg text-sm font-medium whitespace-nowrap text-ink hover:bg-muted sm:h-10 sm:w-auto sm:px-3"
    >
      <UserIcon className="size-5 sm:size-4" aria-hidden="true" />
      {/* Icon-only on phones, where the header has no room for the label. */}
      <span className="sr-only sm:not-sr-only">Sign in</span>
    </Link>
  );
}

/**
 * Client island so public pages stay fully static: the session is read in the
 * browser after hydration. This is for display only; every protected page and
 * server action re-checks the session on the server.
 */
export function AccountMenu() {
  const supabase = getBrowserSupabase();
  const router = useRouter();
  const [state, setState] = useState<AccountState>({ status: "loading" });

  useEffect(() => {
    if (!supabase) return;
    let active = true;

    const load = async (session: Session | null) => {
      if (!session) {
        if (active) setState({ status: "signed-out" });
        return;
      }
      const [{ data: profile }, { data: roles }] = await Promise.all([
        supabase.from("profiles").select("display_name").eq("id", session.user.id).maybeSingle(),
        supabase.from("user_roles").select("role"),
      ]);
      if (!active) return;
      setState({
        status: "signed-in",
        name: profile?.display_name ?? session.user.email ?? "Traveller",
        email: session.user.email ?? "",
        isStaff: (roles ?? []).some((r) => STAFF_ROLES.has(r.role)),
      });
    };

    supabase.auth.getSession().then(({ data }) => load(data.session));
    // Supabase advises against awaiting other Supabase calls inside this
    // callback (it can deadlock), so defer the work.
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setTimeout(() => void load(session), 0);
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [supabase]);

  if (!supabase || state.status === "signed-out") return <SignInLink />;
  if (state.status === "loading") {
    return <span className="inline-block size-11 animate-pulse rounded-lg bg-muted sm:h-10 sm:w-20" aria-hidden="true" />;
  }

  const signOut = async () => {
    await supabase.auth.signOut({ scope: "local" });
    router.push("/");
    router.refresh();
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="inline-flex size-10 items-center justify-center rounded-full hover:bg-muted"
        aria-label={`Account menu for ${state.name}`}
      >
        <Avatar className="size-8">
          <AvatarFallback className="bg-lagoon-50 text-xs font-semibold text-lagoon-700">
            {initials(state.name)}
          </AvatarFallback>
        </Avatar>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="font-normal">
          <span className="block truncate font-medium text-ink">{state.name}</span>
          <span className="block truncate text-xs text-muted-foreground">{state.email}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href={routes.account}>
            <UserIcon aria-hidden="true" /> My account
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={routes.myTrips}>
            <MapIcon aria-hidden="true" /> My trips
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={routes.myReviews}>
            <StarIcon aria-hidden="true" /> My reviews
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={routes.myStories}>
            <BookOpenIcon aria-hidden="true" /> My stories
          </Link>
        </DropdownMenuItem>
        {state.isStaff ? (
          <DropdownMenuItem asChild>
            <Link href={routes.admin}>
              <ShieldIcon aria-hidden="true" /> Admin
            </Link>
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={signOut}>
          <LogOutIcon aria-hidden="true" /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
