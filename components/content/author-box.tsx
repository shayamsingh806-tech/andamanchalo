import Image from "next/image";
import Link from "next/link";
import { BadgeCheck, Users } from "lucide-react";
import type { AuthorRef } from "@/lib/data/pages";
import { isShown } from "@/lib/content/todo";
import { formatDate } from "@/lib/format";
import { routes } from "@/lib/routes";
import { TodoText } from "./todo-text";

/**
 * Author box (E-E-A-T, spec §4 block 12): byline, credentials, "Last
 * updated" and "Fact-checked by". "Fact-checked by" appears only when an
 * editor has actually recorded a fact-checker.
 */
export function AuthorBox({
  author,
  factChecker,
  updatedAt,
}: {
  author: AuthorRef | null;
  factChecker: AuthorRef | null;
  updatedAt: string;
}) {
  const credentials = (author?.credentials ?? []).filter(isShown);
  return (
    <section aria-label="About this page" className="rounded-2xl border bg-sand/40 p-5 sm:p-6">
      <div className="flex items-start gap-4">
        {author?.photo ? (
          <Image
            src={author.photo.url}
            alt={author.photo.alt}
            width={56}
            height={56}
            className="size-14 shrink-0 rounded-full object-cover"
          />
        ) : (
          <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-lagoon-50 text-lagoon-700">
            <Users className="size-6" aria-hidden />
          </span>
        )}
        <div className="min-w-0 text-sm">
          {author ? (
            <p>
              Written by{" "}
              <Link href={routes.author(author.slug)} className="font-semibold text-ink hover:underline">
                {author.name}
              </Link>
              {author.jobTitle && <span className="text-muted-foreground">, {author.jobTitle}</span>}
            </p>
          ) : (
            <p className="font-semibold text-ink">Andaman Chalo editors</p>
          )}
          {credentials.length > 0 && (
            <ul className="mt-1 space-y-0.5 text-muted-foreground">
              {credentials.map((c, i) => (
                <li key={i}>
                  <TodoText value={c} />
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-muted-foreground">
            Last updated: <time dateTime={updatedAt}>{formatDate(updatedAt)}</time>
          </p>
          {factChecker && (
            <p className="mt-1 flex items-center gap-1 text-muted-foreground">
              <BadgeCheck className="size-4 text-success" aria-hidden />
              Fact-checked by{" "}
              <Link href={routes.author(factChecker.slug)} className="font-medium text-ink hover:underline">
                {factChecker.name}
              </Link>
            </p>
          )}
          <p className="mt-2">
            <Link href={routes.editorialPolicy} className="text-lagoon-700 underline underline-offset-2">
              How we research and fact-check
            </Link>
          </p>
        </div>
      </div>
    </section>
  );
}
