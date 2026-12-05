/* eslint-disable @next/next/no-img-element -- admin thumbnails of our own storage images */
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PARTNER_KIND_LABELS, PartnerForm, PartnerRowActions, type PartnerKindValue } from "@/components/admin/ops/partner-form";
import { LoadingBlock } from "@/components/ui/loading";
import { editorClient } from "@/lib/admin/content";
import { requireRole } from "@/lib/auth/session";
import { mediaUrl } from "@/lib/data/media";
import { routes } from "@/lib/routes";

/*
 * /admin/partners: licences, registrations, associations, partners and
 * awards for the about page (spec §10). Admins only (partners RLS).
 * The business's own registration numbers (GSTIN, tourism registration)
 * live in lib/site.ts → business, so they can also go in structured data.
 */

export const metadata: Metadata = { title: "Licences & partners" };

export default function PartnersPage() {
  return (
    <div className="max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Licences &amp; partners</h1>
        <p className="text-sm text-muted-foreground">
          Shown on the{" "}
          <Link href={routes.about} className="underline underline-offset-2">
            about page
          </Link>
          . Only add licences and memberships you hold, with their real numbers.
        </p>
      </div>
      <Suspense fallback={<LoadingBlock className="h-96 w-full" />}>
        <PartnerList />
      </Suspense>
    </div>
  );
}

async function PartnerList() {
  await requireRole(["admin"], routes.adminPartners);
  const supabase = await editorClient();
  const { data, error } = await supabase
    .from("partners")
    .select("id, kind, name, registration_no, url, logo_media_id, position, is_active, logo:media!partners_logo_media_id_fkey(bucket, path, alt_text)")
    .order("kind")
    .order("position")
    .order("name");
  if (error) throw new Error(error.message);

  return (
    <div className="space-y-6">
      <section className="rounded-xl border bg-white p-4">
        <h2 className="mb-3 font-semibold">Add a licence, membership, partner or award</h2>
        <PartnerForm />
      </section>

      {data.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing added yet. The about page leaves these sections out until you add some.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-white">
          <table className="w-full text-sm">
            <caption className="sr-only">Licences, memberships, partners and awards</caption>
            <thead className="border-b bg-muted/50 text-left">
              <tr>
                <th scope="col" className="p-3 font-semibold">
                  Name
                </th>
                <th scope="col" className="p-3 font-semibold">
                  Type
                </th>
                <th scope="col" className="p-3 font-semibold">
                  Number
                </th>
                <th scope="col" className="p-3 font-semibold">
                  Order
                </th>
                <th scope="col" className="p-3 font-semibold">
                  Shown
                </th>
                <th scope="col" className="p-3 font-semibold">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.map((p) => {
                const logo = p.logo as { bucket: string; path: string; alt_text: string } | null;
                const logoUrl = logo ? mediaUrl(logo.bucket, logo.path) : null;
                return (
                  <tr key={p.id} className="border-b align-top last:border-0">
                    <td className="p-3">
                      <span className="flex items-center gap-2">
                        {logoUrl ? <img src={logoUrl} alt="" className="h-8 w-auto max-w-20 object-contain" /> : null}
                        <span className="font-medium">{p.name}</span>
                      </span>
                      {p.url ? <span className="block text-xs break-all text-muted-foreground">{p.url}</span> : null}
                    </td>
                    <td className="p-3">{PARTNER_KIND_LABELS[p.kind as PartnerKindValue]}</td>
                    <td className="p-3">{p.registration_no ?? "—"}</td>
                    <td className="p-3 tabular-nums">{p.position}</td>
                    <td className="p-3">{p.is_active ? "Yes" : "Hidden"}</td>
                    <td className="p-3 text-right">
                      <PartnerRowActions
                        value={{
                          id: p.id,
                          kind: p.kind as PartnerKindValue,
                          name: p.name,
                          registration_no: p.registration_no ?? "",
                          url: p.url ?? "",
                          logo_media_id: p.logo_media_id,
                          position: p.position,
                          is_active: p.is_active,
                          logo: logoUrl && logo ? { url: logoUrl, alt: logo.alt_text } : null,
                        }}
                      />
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
