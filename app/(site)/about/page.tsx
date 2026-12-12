import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Users } from "lucide-react";
import { ContentLayout } from "@/components/content/content-layout";
import { Section } from "@/components/content/section";
import { TodoText } from "@/components/content/todo-text";
import { JsonLd } from "@/components/seo/json-ld";
import { FactList, visibleFacts, type FactRow } from "@/components/trust/fact-list";
import { showTodos } from "@/lib/content/todo";
import { getPartners, getTeam, type Partner, type PartnerKind } from "@/lib/data/pages";
import { routes } from "@/lib/routes";
import { pageMetadata } from "@/lib/seo/metadata";
import { webPageJsonLd } from "@/lib/seo/jsonld";
import { aboutUs, business, isTodo } from "@/lib/site";
import { TRUST_PAGES } from "@/lib/trust/pages";

/*
 * /about (spec §10): who runs Andaman Chalo, the team, and the licences and
 * partners behind it. The story and the numbers come from lib/site.ts →
 * aboutUs: a TODO-VERIFY there shows as a chip in development and stops a
 * production build (scripts/predeploy.mts); null hides that line. Licences,
 * associations and partners come from Admin → Partners.
 */

export const ensureStatic = "navigation";

const page = TRUST_PAGES.about;

export const metadata: Metadata = pageMetadata({
  title: page.title,
  description: page.description,
  path: page.path,
});

const PARTNER_GROUPS: { kind: Exclude<PartnerKind, "licence">; title: string }[] = [
  { kind: "association", title: "Which associations are we members of?" },
  { kind: "partner", title: "Who do we work with?" },
  { kind: "award", title: "Awards and recognition" },
];

export default async function AboutPage() {
  const [team, partners] = await Promise.all([getTeam(), getPartners()]);
  const licences = partners.filter((p) => p.kind === "licence");
  const licenceRows: FactRow[] = [
    { label: "Registered name", value: business.legalName },
    // null: the business has said this registration doesn't apply to it.
    ...(business.tourismRegistration !== null ? [{ label: "Tourism registration", value: business.tourismRegistration }] : []),
    ...(business.gstin !== null ? [{ label: "GSTIN", value: business.gstin }] : []),
    ...licences.map((l) => ({ label: l.name, value: l.registrationNo ?? "Registered" })),
  ];
  const hasLicences = visibleFacts(licenceRows).length > 0;

  return (
    <ContentLayout crumbs={[{ name: page.label, href: page.path }]} eyebrow="About us" title={page.title} meta={<TodoText value={aboutUs.base} />}>
      <JsonLd data={webPageJsonLd("AboutPage", { name: page.title, description: page.description, path: page.path })} />

      <Section title="Who are we?" id="who-we-are">
        <div className="prose-content max-w-prose space-y-3">
          {aboutUs.story.split(/\n\s*\n/).map((paragraph) => (
            <p key={paragraph}>
              <TodoText value={paragraph} />
            </p>
          ))}
          {aboutUs.founded || aboutUs.experience ? (
            <p>
              {aboutUs.founded ? (
                <>
                  Andaman Chalo started in <TodoText value={aboutUs.founded} />.{" "}
                </>
              ) : null}
              <TodoText value={aboutUs.experience} />
            </p>
          ) : null}
        </div>
      </Section>

      <Section title="What do we do?" id="what-we-do">
        <ul className="max-w-prose list-disc space-y-2 pl-5">
          <li>
            We write free guides to the Andaman Islands: places, beaches, activities, ferries and day-by-day{" "}
            <Link href={routes.itineraries} className="text-lagoon-700 underline underline-offset-2">
              itineraries
            </Link>
            .
          </li>
          <li>
            Our{" "}
            <Link href={routes.itineraryBuilder} className="text-lagoon-700 underline underline-offset-2">
              trip planner
            </Link>{" "}
            builds a draft plan only from places in our guides, which you can change day by day.
          </li>
          <li>If you ask, our team turns your plan into a quote and helps you book it.</li>
          <li>
            Travellers{" "}
            <Link href={routes.reviews} className="text-lagoon-700 underline underline-offset-2">
              review
            </Link>{" "}
            the places they visited, and every rating is shown, good or bad.
          </li>
        </ul>
        <p className="mt-3 max-w-prose text-sm">
          How we research and check facts is in our{" "}
          <Link href={routes.editorialPolicy} className="text-lagoon-700 underline underline-offset-2">
            editorial policy
          </Link>
          ; how reviews work is in{" "}
          <Link href={routes.howWeReview} className="text-lagoon-700 underline underline-offset-2">
            how we review
          </Link>
          .
        </p>
      </Section>

      <Section title="Who is on the team?" id="team">
        {showTodos && isTodo(aboutUs.teamPhoto) ? (
          <p className="mb-4">
            <TodoText value={aboutUs.teamPhoto} />
          </p>
        ) : null}
        {team.length ? (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {team.map((member) => (
              <li key={member.id}>
                <Link
                  href={routes.author(member.slug)}
                  className="flex h-full items-center gap-4 rounded-xl border p-4 transition-colors hover:border-lagoon hover:bg-lagoon-50"
                >
                  {member.photo ? (
                    <Image
                      src={member.photo.url}
                      alt=""
                      width={64}
                      height={64}
                      className="size-16 shrink-0 rounded-full object-cover"
                    />
                  ) : (
                    <span className="flex size-16 shrink-0 items-center justify-center rounded-full bg-lagoon-50 text-lagoon-700">
                      <Users className="size-7" aria-hidden />
                    </span>
                  )}
                  <span className="min-w-0">
                    <span className="block font-semibold">{member.name}</span>
                    {member.jobTitle ? (
                      <span className="block text-sm text-muted-foreground">
                        <TodoText value={member.jobTitle} />
                      </span>
                    ) : null}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">Team profiles are on their way.</p>
        )}
      </Section>

      {hasLicences ? (
        <Section title="Licences and registrations" id="licences">
          <FactList rows={licenceRows} />
        </Section>
      ) : null}

      {PARTNER_GROUPS.map(({ kind, title }) => {
        const list = partners.filter((p) => p.kind === kind);
        return list.length ? (
          <Section key={kind} title={title} id={kind}>
            <PartnerGrid partners={list} />
          </Section>
        ) : null;
      })}

      <Section title="How can you reach us?" id="reach-us">
        <p className="max-w-prose">
          Send us a message, email or WhatsApp from our{" "}
          <Link href={routes.contact} className="text-lagoon-700 underline underline-offset-2">
            contact page
          </Link>
          .
        </p>
      </Section>
    </ContentLayout>
  );
}

function PartnerGrid({ partners }: { partners: Partner[] }) {
  return (
    <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
      {partners.map((p) => {
        const body = (
          <>
            {p.logo ? (
              <Image
                src={p.logo.url}
                alt=""
                width={p.logo.width ?? 160}
                height={p.logo.height ?? 80}
                className="h-14 w-auto max-w-full object-contain"
              />
            ) : null}
            <span className="text-sm font-medium">{p.name}</span>
            {p.registrationNo ? <span className="text-xs text-muted-foreground">{p.registrationNo}</span> : null}
          </>
        );
        const box = "flex h-full flex-col items-center justify-center gap-2 rounded-xl border p-4 text-center";
        return (
          <li key={p.id}>
            {p.url ? (
              <a href={p.url} target="_blank" rel="noopener noreferrer" className={`${box} transition-colors hover:border-lagoon`}>
                {body}
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            ) : (
              <div className={box}>{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
