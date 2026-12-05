import { PLACEHOLDER, redirectOrNotFound } from "@/lib/data/lookup";

/*
 * Any address no other route claims: an old URL with a redirect set up in
 * /admin/redirects, else the 404 page. Content routes with dynamic segments
 * do the same for their own unknown slugs.
 */

export const ensureStatic = "navigation";
// Nothing here is worth prefetching; real 307/308/404 status codes matter more.
export const instant = false;

export async function generateStaticParams() {
  return [{ missing: [PLACEHOLDER] }];
}

export default async function MissingPage({ params }: PageProps<"/[...missing]">) {
  const { missing } = await params;
  return redirectOrNotFound(`/${missing.join("/")}`);
}
