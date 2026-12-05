import Image from "next/image";
import Link from "next/link";
import { getTravellerPhotos } from "@/lib/reviews/data";
import type { ReviewTarget } from "@/lib/reviews/schema";
import { routes } from "@/lib/routes";
import { Section } from "./section";

/**
 * "Photos from travellers": pictures attached to approved reviews, each
 * credited to the person who took it (spec §9). Hidden until there are any.
 */
export async function TravellerPhotos({ target, name }: { target: ReviewTarget; name: string }) {
  const photos = await getTravellerPhotos(target);
  if (!photos.length) return null;
  return (
    <Section title={`Photos of ${name} from travellers`} id="traveller-photos">
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {photos.map((p) => (
          <li key={p.id}>
            <figure className="space-y-1">
              <Image
                src={p.url}
                alt={p.alt}
                width={p.width ?? 640}
                height={p.height ?? 480}
                sizes="(min-width: 640px) 33vw, 50vw"
                placeholder={p.blurDataUrl ? "blur" : "empty"}
                blurDataURL={p.blurDataUrl ?? undefined}
                className="aspect-4/3 w-full rounded-xl object-cover"
              />
              <figcaption className="text-xs text-muted-foreground">
                {p.caption ? <>{p.caption} · </> : null}
                Photo:{" "}
                {p.credit ? (
                  <Link href={routes.traveller(p.credit.username)} className="hover:underline">
                    {p.credit.displayName}
                  </Link>
                ) : (
                  "a traveller"
                )}
              </figcaption>
            </figure>
          </li>
        ))}
      </ul>
    </Section>
  );
}
