import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { VerifiedBadge } from "@/components/admin/content/verified-badge";
import { LoadingBlock } from "@/components/ui/loading";
import { editorClient, getAdminIndex } from "@/lib/admin/content";
import { CONTENT_TYPE_INFO } from "@/lib/admin/entities";
import { ownerType } from "@/lib/admin/owners";
import { requireRole } from "@/lib/auth/session";
import { hasTodo } from "@/lib/content/todo";
import { routes } from "@/lib/routes";

/*
 * /admin/faqs: every FAQ on the site in one list, to spot duplicates,
 * placeholders and answers that need checking. Each FAQ is edited on its
 * page's FAQs tab.
 */

export const metadata: Metadata = { title: "FAQs" };

export default function FaqsPage({ searchParams }: PageProps<"/admin/faqs">) {
  return (
    <div className="max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">FAQs</h1>
        <p className="text-sm text-muted-foreground">All questions across the site. Open a page to edit, reorder or verify its FAQs.</p>
      </div>
      <Suspense fallback={<LoadingBlock className="h-96 w-full" />}>
        <FaqList searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function FaqList({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireRole(["editor"], routes.adminFaqs);
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 100) : "";
  const show = sp.show === "check" || sp.show === "todo" ? sp.show : "all";
  const supabase = await editorClient();
  let query = supabase
    .from("faqs")
    .select("id, question, answer, verified_at, needs_verification, destination_id, poi_id, guide_id, itinerary_template_id")
    .order("question")
    .limit(1000);
  if (q) query = query.ilike("question", `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
  if (show === "check") query = query.eq("needs_verification", true);
  const [{ data, error }, index] = await Promise.all([query, getAdminIndex()]);
  if (error) throw new Error(error.message);

  const names = new Map<string, string>([
    ...index.destinations.map((d) => [d.id, d.name] as const),
    ...index.pois.map((p) => [p.id, p.name] as const),
    ...index.guides.map((g) => [g.id, g.title] as const),
    ...index.itineraries.map((i) => [i.id, i.title] as const),
  ]);
  const rows = data
    .map((f) => {
      const [kind, id] = f.destination_id
        ? ["destination", f.destination_id]
        : f.poi_id
          ? ["poi", f.poi_id]
          : f.guide_id
            ? ["guide", f.guide_id]
            : ["itinerary", f.itinerary_template_id!];
      return { ...f, ownerId: id, type: ownerType(index, kind, id), owner: names.get(id) ?? "Unknown page", todo: hasTodo(f.question) || hasTodo(f.answer) };
    })
    .filter((f) => show !== "todo" || f.todo);
  // Questions asked on more than one page (often worth merging or rewording).
  const counts = new Map<string, number>();
  for (const r of rows) counts.set(r.question.toLowerCase(), (counts.get(r.question.toLowerCase()) ?? 0) + 1);

  return (
    <div className="space-y-4">
      <form role="search" className="flex flex-wrap items-end gap-2">
        <label className="text-sm">
          <span className="sr-only">Search questions</span>
          <input name="q" defaultValue={q} placeholder="Search questions" className="rounded-lg border bg-white px-3 py-2 text-sm" />
        </label>
        <label className="text-sm">
          <span className="sr-only">Show</span>
          <select name="show" defaultValue={show} className="rounded-lg border bg-white px-3 py-2 text-sm">
            <option value="all">All FAQs</option>
            <option value="check">Marked &ldquo;needs checking&rdquo;</option>
            <option value="todo">With TODO-VERIFY placeholders</option>
          </select>
        </label>
        <button type="submit" className="rounded-lg border bg-white px-3 py-2 text-sm font-semibold hover:bg-muted">
          Filter
        </button>
      </form>
      <p className="text-sm text-muted-foreground">
        {rows.length} {rows.length === 1 ? "question" : "questions"}
      </p>
      <ul className="space-y-3">
        {rows.map((f) => (
          <li key={f.id} className="rounded-xl border bg-white p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="font-semibold">{f.question}</p>
              <VerifiedBadge verifiedAt={f.verified_at} needsVerification={f.needs_verification} />
            </div>
            <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{f.answer}</p>
            <p className="mt-2 flex flex-wrap gap-x-3 text-xs">
              {f.type ? (
                <Link href={routes.adminEdit(f.type, f.ownerId, "faqs")} className="font-medium text-lagoon-700 hover:underline">
                  {f.owner} ({CONTENT_TYPE_INFO[f.type].label.toLowerCase()})
                </Link>
              ) : (
                <span>{f.owner}</span>
              )}
              {f.todo ? <span className="font-medium text-amber-700">Has a TODO-VERIFY placeholder (hidden on the live site)</span> : null}
              {(counts.get(f.question.toLowerCase()) ?? 0) > 1 ? <span className="font-medium text-amber-700">Asked on more than one page</span> : null}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
