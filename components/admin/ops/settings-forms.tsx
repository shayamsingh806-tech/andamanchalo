"use client";

import { useId, useState } from "react";
import { saveSetting, type SettingKey } from "@/lib/admin/settings-actions";
import { describedBy, FieldShell, inputClass, StatusLine, SubmitButton, useAdminAction } from "../form-bits";

/** One settings card: a form that saves a single site_settings row. */
function SettingForm<T extends Record<string, unknown>>({
  settingKey,
  initial,
  children,
}: {
  settingKey: SettingKey;
  initial: T;
  children: (value: T, set: (patch: Partial<T>) => void, errors: Record<string, string>) => React.ReactNode;
}) {
  const [value, setValue] = useState(initial);
  const { pending, status, fields, run } = useAdminAction();
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => saveSetting(settingKey, value), { success: "Saved." });
      }}
    >
      {children(value, (patch) => setValue((v) => ({ ...v, ...patch })), fields)}
      <div className="flex items-center gap-3">
        <SubmitButton pending={pending}>Save</SubmitButton>
        <StatusLine status={status} />
      </div>
    </form>
  );
}

export function WhatsappForm({ number, envFallback }: { number: string; envFallback: string | null }) {
  const uid = useId();
  return (
    <SettingForm settingKey="whatsapp" initial={{ number }}>
      {(v, set, errors) => (
        <FieldShell
          id={uid}
          label="WhatsApp number"
          hint={
            envFallback
              ? `With the country code. Leave empty to use the deployment default (${envFallback}).`
              : "With the country code. Leave empty to hide every WhatsApp button."
          }
          error={errors.number}
        >
          <input
            id={uid}
            type="tel"
            className={inputClass}
            value={v.number}
            placeholder="+91 …"
            onChange={(e) => set({ number: e.target.value })}
            aria-describedby={describedBy(uid, "hint", errors.number)}
            aria-invalid={Boolean(errors.number)}
          />
        </FieldShell>
      )}
    </SettingForm>
  );
}

export function AnalyticsForm({ ga4Id, clarityId }: { ga4Id: string; clarityId: string }) {
  const uid = useId();
  return (
    <SettingForm settingKey="analytics" initial={{ ga4_id: ga4Id, clarity_id: clarityId }}>
      {(v, set, errors) => (
        <div className="grid gap-4 sm:grid-cols-2">
          <FieldShell id={`${uid}-ga4`} label="Google Analytics 4 measurement ID" error={errors.ga4_id}>
            <input id={`${uid}-ga4`} className={inputClass} value={v.ga4_id} placeholder="G-…" onChange={(e) => set({ ga4_id: e.target.value })} />
          </FieldShell>
          <FieldShell id={`${uid}-clarity`} label="Microsoft Clarity project ID" error={errors.clarity_id}>
            <input id={`${uid}-clarity`} className={inputClass} value={v.clarity_id} onChange={(e) => set({ clarity_id: e.target.value })} />
          </FieldShell>
        </div>
      )}
    </SettingForm>
  );
}

export function PrivacyForm({ leadRetentionMonths }: { leadRetentionMonths: number | null }) {
  const uid = useId();
  return (
    <SettingForm settingKey="privacy" initial={{ lead_retention_months: leadRetentionMonths === null ? "" : String(leadRetentionMonths) }}>
      {(v, set, errors) => (
        <FieldShell
          id={`${uid}-months`}
          label="Anonymise enquiries after (months)"
          hint="Removes names, contact details and messages from enquiries this many months after they arrive. Leave empty to keep them until you delete them. The privacy policy must give the same number."
          error={errors.lead_retention_months}
        >
          <input
            id={`${uid}-months`}
            type="number"
            min={1}
            max={120}
            className={`${inputClass} sm:max-w-32`}
            value={v.lead_retention_months}
            aria-describedby={describedBy(`${uid}-months`, "hint", errors.lead_retention_months)}
            aria-invalid={Boolean(errors.lead_retention_months)}
            onChange={(e) => set({ lead_retention_months: e.target.value })}
          />
        </FieldShell>
      )}
    </SettingForm>
  );
}

export function CrawlersForm({ crawlers }: { crawlers: Record<string, boolean> }) {
  return (
    <SettingForm settingKey="ai_crawlers" initial={crawlers}>
      {(v, set) => (
        <fieldset className="space-y-2">
          <legend className="sr-only">AI crawlers allowed in robots.txt</legend>
          {Object.keys(v).map((name) => (
            <label key={name} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={Boolean(v[name])} onChange={(e) => set({ [name]: e.target.checked } as Partial<typeof v>)} />
              <span className="font-mono">{name}</span>
            </label>
          ))}
        </fieldset>
      )}
    </SettingForm>
  );
}

export function LimitsForm({ settingKey, guest, user, unit }: { settingKey: "search_limits" | "itinerary_limits"; guest: number; user: number; unit: string }) {
  const uid = useId();
  return (
    <SettingForm settingKey={settingKey} initial={{ guest_per_hour: guest, user_per_hour: user }}>
      {(v, set, errors) => (
        <div className="grid gap-4 sm:grid-cols-2">
          <FieldShell id={`${uid}-guest`} label={`${unit} per hour, visitors`} error={errors.guest_per_hour}>
            <input
              id={`${uid}-guest`}
              type="number"
              min={0}
              max={1000}
              className={inputClass}
              value={v.guest_per_hour}
              onChange={(e) => set({ guest_per_hour: Number(e.target.value) })}
            />
          </FieldShell>
          <FieldShell id={`${uid}-user`} label={`${unit} per hour, signed-in travellers`} error={errors.user_per_hour}>
            <input
              id={`${uid}-user`}
              type="number"
              min={0}
              max={1000}
              className={inputClass}
              value={v.user_per_hour}
              onChange={(e) => set({ user_per_hour: Number(e.target.value) })}
            />
          </FieldShell>
        </div>
      )}
    </SettingForm>
  );
}
