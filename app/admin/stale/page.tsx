import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LoadingBlock } from "@/components/ui/loading";
import { editorClient, getAdminIndex } from "@/lib/admin/content";
import { CONTENT_TYPE_INFO, STATUS_LABELS } from "@/lib/admin/entities";
import { ownerType } from "@/lib/admin/owners";
import { STALE_MONTHS } from "@/lib/admin/seo-check";
import { requireRole } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import { routes } from "@/lib/routes";

/*
 * /admin/stale (spec §11): facts that need checking: fact blocks, FAQs and
 * transfer routes marked "needs checking", never verified, or last verified
 * more than N months ago. Published pages come first.
 */

export const metadata: Metadata = { title: "Stale content" };

const MONTH_CHOICES = [3, 6, 12];
const ITEM_LABELS: Record<string, string> = { block: "Fact block", faq: "FAQ", transfer: "Transfer route" };

export default function StalePage({ searchParams }: PageProps<"/admin/stale">) {
  return (
    <div className="max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Stale content</h1>
        <p className="text-sm text-muted-foreground">
          Facts to check against official sources. Open the page, confirm or correct the fact, then use &ldquo;Save and mark verified today&rdquo;.
        </p>
      </div>
      <Suspense fallback={<LoadingBlock className="h-96 w-full" />}>
        <Report searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Report({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireRole(["editor"], routes.adminStale);
  const sp = await searchParams;
  const months = MONTH_CHOICES.includes(Number(sp.months)) ? Number(sp.months) : STALE_MONTHS;
  const supabase = await editorClient();
  const [{ data, error }, index] = await Promise.all([supabase.rpc("admin_stale_content", { p_months: months }), getAdminIndex()]);
  if (error) throw new Error(error.message);

  const published = data.filter((r) => r.owner_status === "published").length;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm">
          <strong>{data.length}</strong> {data.length === 1 ? "item" : "items"}, {published} on published pages.
        </p>
        <nav aria-label="Verified within" className="flex gap-1 text-sm">
          {MONTH_CHOICES.map((m) => (
            <Link
              key={m}
              href={`${routes.adminStale}?months=${m}`}
              aria-current={m === months ? "page" : undefined}
              className={m === months ? "rounded-lg bg-ink px-3 py-1.5 font-semibold text-white" : "rounded-lg bg-white px-3 py-1.5 font-semibold hover:bg-muted"}
            >
              {m} months
            </Link>
          ))}
        </nav>
      </div>
      {data.length === 0 ? (
        <p className="rounded-xl border bg-white p-6 text-sm">Everything has been verified in the last {months} months.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-white">
          <table className="w-full text-sm">
            <caption className="sr-only">Facts not verified in the last {months} months</caption>
            <thead className="border-b bg-muted/50 text-left">
              <tr>
                <th scope="col" className="p-3 font-semibold">
                  Fact
                </th>
                <th scope="col" className="p-3 font-semibold">
                  Page
                </th>
                <th scope="col" className="p-3 font-semibold">
                  Last verified
                </th>
              </tr>
            </thead>
            <tbody>
              {data.map((r) => {
                const type = ownerType(index, r.owner_type, r.owner_id);
                const tab = r.item_type === "faq" ? "faqs" : "blocks";
                return (
                  <tr key={`${r.item_type}-${r.item_id}`} className="border-b align-top last:border-0">
                    <td className="p-3">
                      <span className="block text-xs text-muted-foreground">{ITEM_LABELS[r.item_type] ?? r.item_type}</span>
                      <span className="first-letter:uppercase">{r.label}</span>
                    </td>
                    <td className="p-3">
                      {type ? (
                        <Link href={routes.adminEdit(type, r.owner_id, tab)} className="font-medium text-lagoon-700 hover:underline">
                          {r.owner_name}
                        </Link>
                      ) : (
                        <span className="font-medium">{r.owner_name}</span>
                      )}
                      <span className="block text-xs text-muted-foreground">
                        {type ? CONTENT_TYPE_INFO[type].label : "Transfer route (no admin form yet: edit in Supabase)"} ·{" "}
                        {STATUS_LABELS[r.owner_status]}
                      </span>
                    </td>
                    <td className="p-3 whitespace-nowrap">
                      {r.verified_at ? formatDate(r.verified_at) : <span className="text-amber-700">Never</span>}
                      {r.needs_verification ? <span className="block text-xs text-amber-700">Marked &ldquo;needs checking&rdquo;</span> : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
