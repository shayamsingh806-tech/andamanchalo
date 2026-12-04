import type { Metadata } from "next";
import { Suspense } from "react";
import { getUserRoles } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Dashboard" };

/** Phase 1 placeholder: the moderation queue, CMS and leads arrive in Phase 6. */
export default function AdminHome() {
  return (
    <div className="max-w-3xl">
      <h1 className="text-2xl font-bold">Admin dashboard</h1>
      <p className="mt-2 text-muted-foreground">
        Content management, the review and story moderation queue, leads and settings will live here.
      </p>
      <Suspense>
        <Roles />
      </Suspense>
    </div>
  );
}

async function Roles() {
  const roles = await getUserRoles();
  return <p className="mt-6 text-sm text-muted-foreground">Your roles: {roles.join(", ") || "none"}</p>;
}
