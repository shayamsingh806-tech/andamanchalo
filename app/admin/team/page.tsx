import type { Metadata } from "next";
import { Suspense } from "react";
import { FindAccountForm, RoleSwitches } from "@/components/admin/ops/team-forms";
import { LoadingBlock } from "@/components/ui/loading";
import { editorClient } from "@/lib/admin/content";
import { ROLE_INFO, STAFF_ROLES } from "@/lib/admin/team";
import { requireRole } from "@/lib/auth/session";
import { routes } from "@/lib/routes";

/*
 * /admin/team: who has a staff role, and giving or removing roles. Admins
 * only. Roles change through admin_set_role(), which also refuses to let an
 * admin remove their own admin role.
 */

export const metadata: Metadata = { title: "Team" };

export default function TeamPage() {
  return (
    <div className="max-w-4xl space-y-6">
      <h1 className="text-2xl font-bold">Team</h1>
      <Suspense fallback={<LoadingBlock className="h-96 w-full" />}>
        <Team />
      </Suspense>
    </div>
  );
}

async function Team() {
  const { user } = await requireRole(["admin"], routes.adminTeam);
  const supabase = await editorClient();
  const { data, error } = await supabase.rpc("admin_list_staff");
  if (error) throw new Error(error.message);

  return (
    <div className="space-y-8">
      <dl className="grid gap-3 rounded-xl border bg-white p-4 text-sm sm:grid-cols-3">
        {STAFF_ROLES.map((r) => (
          <div key={r}>
            <dt className="font-semibold">{ROLE_INFO[r].label}</dt>
            <dd className="text-muted-foreground">{ROLE_INFO[r].can}</dd>
          </div>
        ))}
      </dl>

      <section aria-labelledby="staff-heading" className="space-y-3">
        <h2 id="staff-heading" className="text-lg font-semibold">
          Staff ({data.length})
        </h2>
        <div className="overflow-x-auto rounded-xl border bg-white">
          <table className="w-full text-sm">
            <caption className="sr-only">Staff accounts and their roles</caption>
            <thead className="border-b bg-muted/50 text-left">
              <tr>
                <th scope="col" className="p-3 font-semibold">
                  Account
                </th>
                <th scope="col" className="p-3 font-semibold">
                  Roles
                </th>
              </tr>
            </thead>
            <tbody>
              {data.map((m) => (
                <tr key={m.user_id} className="border-b align-top last:border-0">
                  <td className="p-3">
                    <span className="font-medium">{m.display_name || m.email}</span>
                    {m.user_id === user.id ? <span className="ml-1 text-xs text-muted-foreground">(you)</span> : null}
                    {m.display_name ? <span className="block text-xs text-muted-foreground">{m.email}</span> : null}
                  </td>
                  <td className="p-3">
                    <RoleSwitches
                      key={`${m.user_id}-${m.roles.join()}`}
                      member={{ userId: m.user_id, email: m.email, displayName: m.display_name, roles: m.roles }}
                      isSelf={m.user_id === user.id}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="add-heading" className="space-y-3 rounded-xl border bg-white p-5">
        <div>
          <h2 id="add-heading" className="text-lg font-semibold">
            Give someone a role
          </h2>
          <p className="text-sm text-muted-foreground">
            They sign in on the site once with their email, then you find the account here. Removing every role leaves them a
            normal traveller account.
          </p>
        </div>
        <FindAccountForm selfId={user.id} />
      </section>
    </div>
  );
}
