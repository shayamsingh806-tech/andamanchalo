/**
 * Renders validated JSON-LD (lib/seo/jsonld.ts). `<` is escaped so text from
 * the database can never close the script tag.
 */
export function JsonLd({ data }: { data: object | null | undefined | Array<object | null | undefined> }) {
  const items = (Array.isArray(data) ? data : [data]).filter((d): d is object => Boolean(d));
  if (items.length === 0) return null;
  return (
    <>
      {items.map((item, i) => (
        <script
          key={i}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(item).replace(/</g, "\\u003c") }} // escaped: cannot close the tag
        />
      ))}
    </>
  );
}
