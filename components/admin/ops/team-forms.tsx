"use client";

import { useId, useState } from "react";
import { findAccount, setStaffRole } from "@/lib/admin/team-actions";
import { ROLE_INFO, STAFF_ROLES, type StaffRoleName, type TeamMember } from "@/lib/admin/team";
import { FieldShell, inputClass, StatusLine, SubmitButton, useAdminAction } from "../form-bits";

/*
 * Team screen forms: role switches for one account, and a lookup by sign-in
 * email to give someone a role. Changes apply at the person's next page load.
 */

export function RoleSwitches({ member, isSelf }: { member: TeamMember; isSelf: boolean }) {
  // Local copy so a looked-up account (not in the server-rendered list) shows the change too.
  const [roles, setRoles] = useState(member.roles);
  const { pending, status, run } = useAdminAction();
  const toggle = (role: StaffRoleName, grant: boolean) => {
    if (!grant && role === "admin" && !window.confirm(`Remove admin from ${member.email}? They lose leads, settings and the team screen.`)) return;
    run(() => setStaffRole({ userId: member.userId, role, grant }), {
      success: grant ? `${ROLE_INFO[role].label} added.` : `${ROLE_INFO[role].label} removed.`,
      onOk: () => setRoles((r) => (grant ? [...r, role] : r.filter((x) => x !== role))),
    });
  };
  return (
    <fieldset className="space-y-1" disabled={pending}>
      <legend className="sr-only">Roles for {member.email}</legend>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {STAFF_ROLES.map((role) => {
          const has = roles.includes(role);
          const locked = isSelf && role === "admin";
          return (
            <label key={role} className="flex items-center gap-1.5 text-sm" title={locked ? "You can't remove your own admin role." : ROLE_INFO[role].can}>
              <input type="checkbox" checked={has} disabled={locked} onChange={(e) => toggle(role, e.target.checked)} />
              {ROLE_INFO[role].label}
            </label>
          );
        })}
      </div>
      <StatusLine status={status} />
    </fieldset>
  );
}

export function FindAccountForm({ selfId }: { selfId: string }) {
  const uid = useId();
  const [email, setEmail] = useState("");
  const [found, setFound] = useState<{ query: string; account: TeamMember | null } | null>(null);
  const { pending, status, fields, run } = useAdminAction();
  return (
    <div className="space-y-4">
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const query = email.trim();
          run(() => findAccount({ email: query }), { refresh: false, onOk: (res) => setFound({ query, account: res.account }) });
        }}
      >
        <FieldShell id={`${uid}-email`} label="Sign-in email" error={fields.email} className="min-w-64 flex-1">
          <input id={`${uid}-email`} type="email" required className={inputClass} value={email} onChange={(e) => setEmail(e.target.value)} />
        </FieldShell>
        <SubmitButton pending={pending} variant="secondary">
          Find account
        </SubmitButton>
      </form>
      <StatusLine status={status} />
      {found ? (
        found.account ? (
          <div className="space-y-2 rounded-lg border p-3">
            <p className="text-sm">
              <span className="font-medium">{found.account.displayName || found.account.email}</span>
              {found.account.displayName ? <span className="text-muted-foreground"> · {found.account.email}</span> : null}
            </p>
            <RoleSwitches key={found.account.userId} member={found.account} isSelf={found.account.userId === selfId} />
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            No account uses {found.query}. They need to sign in on the site once before you can give them a role.
          </p>
        )
      ) : null}
    </div>
  );
}
