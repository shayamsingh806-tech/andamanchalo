import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CreateForm } from "@/components/admin/content/create-form";
import { LoadingBlock } from "@/components/ui/loading";
import { editorClient, listContent, loadOptions } from "@/lib/admin/content";
import { CONTENT_TYPE_INFO, isContentType, STATUS_LABELS, type ContentType } from "@/lib/admin/entities";
import { requireRole } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import { routes } from "@/lib/routes";
import { cn } from "@/lib/utils";

/*
 * /admin/content/<type>: every page of one type, drafts included, with a
 * search box, a status filter and a form to start a new draft.
 */

export const metadata: Metadata = { title: "Content" };

const STATUS_STYLE: Record<string, string> = {
  draft: "bg-muted text-ink",
  in_review: "bg-amber-50 text-amber-800",
  published: "bg-lagoon-50 text-lagoon-700",
  archived: "bg-muted text-muted-foreground",
  active: "bg-lagoon-50 text-lagoon-700",
  inactive: "bg-muted text-muted-foreground",
};

export default function ContentListPage({ params, searchParams }: PageProps<"/admin/content/[type]">) {
  return (
    <div className="max-w-6xl">
      <Suspense fallback={<LoadingBlock className="h-96 w-full" />}>
        <ContentList params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function ContentList({
  params,
  searchParams,
}: {
  params: Promise<{ type: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { type } = await params;
  if (!isContentType(type)) notFound();
  await requireRole(["editor"], routes.adminContent(type));
  const info = CONTENT_TYPE_INFO[type];
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const status = typeof sp.status === "string" ? sp.status : "";
  const supabase = await editorClient();
  const [rows, options] = await Promise.all([listContent(supabase, type, { q, status }), loadOptions(supabase)]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-2xl font-bold">{info.plural}</h1>
        <form className="flex flex-wrap items-end gap-2" role="search">
          <label className="text-sm">
            <span className="sr-only">Search {info.plural.toLowerCase()}</span>
            <input name="q" defaultValue={q} placeholder="Search by name" className="rounded-lg border bg-white px-3 py-2 text-sm" />
          </label>
          <label className="text-sm">
            <span className="sr-only">Status</span>
            <select name="status" defaultValue={status} className="rounded-lg border bg-white px-3 py-2 text-sm">
              <option value="">All statuses</option>
              {type === "author" ? (
                <>
                  <option value="published">Active</option>
                  <option value="archived">Inactive</option>
                </>
              ) : (
                Object.entries(STATUS_LABELS).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))
              )}
            </select>
          </label>
          <button type="submit" className="rounded-lg border bg-white px-3 py-2 text-sm font-semibold hover:bg-muted">
            Filter
          </button>
        </form>
      </div>

      <details className="rounded-xl border bg-white p-4" open={rows.length === 0 && !q && !status}>
        <summary className="cursor-pointer font-semibold">New {info.label.toLowerCase()}</summary>
        <div className="mt-4">
          <CreateForm type={type} options={options} />
        </div>
      </details>

      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{q || status ? "Nothing matches those filters." : `No ${info.plural.toLowerCase()} yet.`}</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-white">
          <table className="w-full text-sm">
            <caption className="sr-only">{info.plural}</caption>
            <thead className="border-b bg-muted/50 text-left">
              <tr>
                <th scope="col" className="p-3 font-semibold">
                  Name
                </th>
                <th scope="col" className="p-3 font-semibold">
                  {contextLabel(type)}
                </th>
                <th scope="col" className="p-3 font-semibold">
                  Status
                </th>
                <th scope="col" className="p-3 font-semibold">
                  Last saved
                </th>
                <th scope="col" className="p-3 font-semibold">
                  <span className="sr-only">Live page</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b last:border-0">
                  <td className="p-3">
                    <Link href={routes.adminEdit(type, r.id)} className="font-medium text-lagoon-700 hover:underline">
                      {r.name}
                    </Link>
                    <span className="block text-xs text-muted-foreground">/{r.slug}</span>
                  </td>
                  <td className="p-3 text-muted-foreground">{r.context ?? "—"}</td>
                  <td className="p-3">
                    <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", STATUS_STYLE[r.status])}>
                      {r.status === "active" ? "Active" : r.status === "inactive" ? "Inactive" : STATUS_LABELS[r.status]}
                    </span>
                    {r.noindex ? <span className="ml-1 text-xs text-amber-700">noindex</span> : null}
                  </td>
                  <td className="p-3 whitespace-nowrap text-muted-foreground">{formatDate(r.updatedAt)}</td>
                  <td className="p-3 text-right">
                    {r.path && (r.status === "published" || r.status === "active") ? (
                      <Link href={r.path} target="_blank" rel="noopener" className="text-xs font-medium text-lagoon-700 hover:underline">
                        View<span className="sr-only"> {r.name} (opens in a new tab)</span>
                      </Link>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function contextLabel(type: ContentType): string {
  switch (type) {
    case "region":
      return "Country";
    case "place":
      return "Region";
    case "attraction":
    case "activity":
      return "Place and category";
    case "guide":
      return "Category";
    case "itinerary":
      return "Length and region";
    case "author":
      return "Role";
    default:
      return "";
  }
}
