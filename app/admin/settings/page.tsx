import type { Metadata } from "next";
import { Suspense } from "react";
import { AutoApproveForm } from "@/components/admin/moderation-actions";
import { AnalyticsForm, CrawlersForm, LimitsForm, PrivacyForm, WhatsappForm } from "@/components/admin/ops/settings-forms";
import { LoadingBlock } from "@/components/ui/loading";
import { editorClient } from "@/lib/admin/content";
import { requireRole } from "@/lib/auth/session";
import { publicEnv } from "@/lib/env";
import { autoApproveSettingSchema } from "@/lib/reviews/screen-rules";
import { routes } from "@/lib/routes";
import { parseAiCrawlers } from "@/lib/seo/robots";

/* /admin/settings (spec §11): site-wide switches. Admins only. */

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-2xl font-bold">Settings</h1>
      <Suspense fallback={<LoadingBlock className="h-96 w-full" />}>
        <Settings />
      </Suspense>
    </div>
  );
}

function Card({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 rounded-xl border bg-white p-5">
      <div>
        <h2 className="font-semibold">{title}</h2>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      {children}
    </section>
  );
}

async function Settings() {
  await requireRole(["admin"], routes.adminSettings);
  const supabase = await editorClient();
  const { data, error } = await supabase.from("site_settings").select("key, value");
  if (error) throw new Error(error.message);
  const get = (key: string) => (data.find((r) => r.key === key)?.value ?? {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const int = (v: unknown, d: number) => (typeof v === "number" ? v : d);
  const auto = autoApproveSettingSchema.safeParse(get("auto_approve"));
  const search = get("search_limits");
  const itinerary = get("itinerary_limits");

  return (
    <div className="space-y-6">
      <Card title="WhatsApp" description="Used by the floating chat button, the &ldquo;Ask on WhatsApp&rdquo; links and quote requests.">
        <WhatsappForm number={str(get("whatsapp").number)} envFallback={publicEnv.NEXT_PUBLIC_WHATSAPP_NUMBER ?? null} />
      </Card>
      <Card
        title="AI crawlers"
        description="Which AI crawlers robots.txt lets in. Search engines are always allowed; preview deployments block everyone."
      >
        <CrawlersForm crawlers={parseAiCrawlers(get("ai_crawlers"))} />
      </Card>
      <Card
        title="Review and story auto-approval"
        description="Publish traveller posts straight away when the author's trust level is high enough and the automatic checks raise nothing. Off by default."
      >
        <AutoApproveForm enabled={auto.success ? auto.data.enabled : false} minTrustLevel={auto.success ? auto.data.min_trust_level : 3} />
      </Card>
      <Card
        title="Analytics"
        description="Loaded only after a visitor accepts analytics cookies in the cookie banner. Leave both empty and no banner is shown."
      >
        <AnalyticsForm ga4Id={str(get("analytics").ga4_id)} clarityId={str(get("analytics").clarity_id)} />
      </Card>
      <Card
        title="Privacy: keeping enquiries"
        description="A daily job also deletes hashed IP addresses after 90 days and search records after 13 months (see the privacy policy)."
      >
        <PrivacyForm leadRetentionMonths={typeof get("privacy").lead_retention_months === "number" ? (get("privacy").lead_retention_months as number) : null} />
      </Card>
      <Card title="AI search limits" description="Questions answered by AI per person per hour. Plain search results are never limited. 0 turns AI answers off for that group.">
        <LimitsForm settingKey="search_limits" unit="AI answers" guest={int(search.guest_per_hour, 20)} user={int(search.user_per_hour, 60)} />
      </Card>
      <Card title="AI itinerary limits" description="AI-drafted itineraries per person per hour. 0 turns AI drafts off; the quick planner always works.">
        <LimitsForm settingKey="itinerary_limits" unit="AI itineraries" guest={int(itinerary.guest_per_hour, 5)} user={int(itinerary.user_per_hour, 20)} />
      </Card>
    </div>
  );
}
