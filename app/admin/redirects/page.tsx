import type { Metadata } from "next";
import { Suspense } from "react";
import { RedirectForm, RedirectRowActions } from "@/components/admin/ops/redirect-form";
import { LoadingBlock } from "@/components/ui/loading";
import { editorClient } from "@/lib/admin/content";
import { requireRole } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import { routes } from "@/lib/routes";

/*
 * /admin/redirects: old addresses and where they now go. Slug changes add
 * rows automatically ("Automatic"); editors add the rest.
 */

export const metadata: Metadata = { title: "Redirects" };

export default function RedirectsPage({ searchParams }: PageProps<"/admin/redirects">) {
  return (
    <div className="max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Redirects</h1>
        <p className="text-sm text-muted-foreground">
          Changing a page&apos;s address adds a redirect automatically. Add one here for any other old link, such as pages from a previous site.
        </p>
      </div>
      <Suspense fallback={<LoadingBlock className="h-96 w-full" />}>
        <RedirectList searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function RedirectList({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireRole(["editor"], routes.adminRedirects);
  const sp = await searchParams;
  // Characters that would break a PostgREST or() filter are dropped.
  const q = typeof sp.q === "string" ? sp.q.replace(/[,()"\\%_]/g, " ").trim().slice(0, 100) : "";
  const supabase = await editorClient();
  let query = supabase
    .from("redirects")
    .select("id, from_path, to_path, status_code, match_prefix, auto_created, created_at")
    .order("created_at", { ascending: false })
    .limit(300);
  if (q) query = query.or(`from_path.ilike.%${q}%,to_path.ilike.%${q}%`);
  const { data, error } = await query;
  if (error) throw new Error(error.message);

  return (
    <div className="space-y-6">
      <section className="rounded-xl border bg-white p-4">
        <h2 className="mb-3 font-semibold">Add a redirect</h2>
        <RedirectForm />
      </section>

      <form role="search" className="flex gap-2">
        <label className="text-sm">
          <span className="sr-only">Search redirects</span>
          <input name="q" defaultValue={q} placeholder="Search addresses" className="rounded-lg border bg-white px-3 py-2 text-sm" />
        </label>
        <button type="submit" className="rounded-lg border bg-white px-3 py-2 text-sm font-semibold hover:bg-muted">
          Search
        </button>
      </form>

      {data.length === 0 ? (
        <p className="text-sm text-muted-foreground">{q ? "No redirects match." : "No redirects yet."}</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-white">
          <table className="w-full text-sm">
            <caption className="sr-only">Redirects, newest first</caption>
            <thead className="border-b bg-muted/50 text-left">
              <tr>
                <th scope="col" className="p-3 font-semibold">
                  Old address
                </th>
                <th scope="col" className="p-3 font-semibold">
                  New address
                </th>
                <th scope="col" className="p-3 font-semibold">
                  Type
                </th>
                <th scope="col" className="p-3 font-semibold">
                  Added
                </th>
                <th scope="col" className="p-3">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.map((r) => (
                <tr key={r.id} className="border-b align-top last:border-0">
                  <td className="p-3 font-mono text-xs break-all">
                    {r.from_path}
                    {r.match_prefix ? <span className="text-muted-foreground">/…</span> : null}
                  </td>
                  <td className="p-3 font-mono text-xs break-all">
                    {r.to_path}
                    {r.match_prefix ? <span className="text-muted-foreground">/…</span> : null}
                  </td>
                  <td className="p-3 whitespace-nowrap">
                    {r.status_code}
                    {r.auto_created ? <span className="ml-1 rounded-full bg-muted px-2 py-0.5 text-xs">Automatic</span> : null}
                  </td>
                  <td className="p-3 whitespace-nowrap text-muted-foreground">{formatDate(r.created_at)}</td>
                  <td className="p-3 text-right">
                    <RedirectRowActions
                      value={{
                        id: r.id,
                        from_path: r.from_path,
                        to_path: r.to_path,
                        status_code: r.status_code as 301 | 302 | 308,
                        match_prefix: r.match_prefix,
                      }}
                    />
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
