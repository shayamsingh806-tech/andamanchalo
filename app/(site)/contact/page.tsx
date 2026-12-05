import type { Metadata } from "next";
import Link from "next/link";
import { Section } from "@/components/content/section";
import { ContentLayout } from "@/components/content/content-layout";
import { TodoChip } from "@/components/content/todo-text";
import { JsonLd } from "@/components/seo/json-ld";
import { ContactForm } from "@/components/trust/contact-form";
import { FactList, type FactRow } from "@/components/trust/fact-list";
import { OfficeMap } from "@/components/trust/office-map";
import { showTodos } from "@/lib/content/todo";
import { getWhatsappNumber } from "@/lib/data/settings";
import { routes } from "@/lib/routes";
import { webPageJsonLd } from "@/lib/seo/jsonld";
import { pageMetadata } from "@/lib/seo/metadata";
import { business, isTodo, site, whatsappLink } from "@/lib/site";
import { TRUST_PAGES } from "@/lib/trust/pages";

/*
 * /contact (spec §10): address, map, phone, WhatsApp, email, hours and a
 * message form. Business details come from lib/site.ts (TODO-VERIFY until
 * confirmed, hidden in production); the WhatsApp number from Admin →
 * Settings. The form saves a lead (lib/contact/actions.ts).
 */

export const ensureStatic = "navigation";

const page = TRUST_PAGES.contact;

export const metadata: Metadata = pageMetadata({
  title: page.title,
  description: page.description,
  path: page.path,
});

const link = "font-medium text-lagoon-700 underline underline-offset-2";

export default async function ContactPage() {
  const whatsapp = whatsappLink(await getWhatsappNumber(), `Hi ${site.name}, I have a question about an Andaman trip.`);
  const details: FactRow[] = [
    {
      label: "Email",
      value: business.email,
      render: (v) => (
        <a href={`mailto:${v}`} className={link}>
          {v}
        </a>
      ),
    },
    {
      label: "Phone",
      value: business.phone,
      render: (v) => (
        <a href={`tel:${v.replace(/\s/g, "")}`} className={link}>
          {v}
        </a>
      ),
    },
    { label: "Hours", value: business.supportHours },
    { label: "Office", value: business.address },
  ];
  const office = business.officeCoordinates;

  return (
    <ContentLayout
      crumbs={[{ name: page.label, href: page.path }]}
      eyebrow="Contact us"
      title={page.title}
      meta="Ask us anything about an Andaman trip, or ask for a quote for a plan you've made."
      sidebar={
        <aside aria-labelledby="contact-details" className="space-y-4 rounded-xl border p-5 lg:sticky lg:top-24">
          <h2 id="contact-details" className="text-lg font-semibold">
            Other ways to reach us
          </h2>
          <FactList rows={details} className="space-y-3 text-sm [&_dd]:mt-0.5" />
          {whatsapp ? (
            <a
              href={whatsapp}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-11 items-center justify-center rounded-lg bg-whatsapp px-4 text-sm font-semibold text-white hover:opacity-90"
            >
              Chat on WhatsApp<span className="sr-only"> (opens in a new tab)</span>
            </a>
          ) : null}
        </aside>
      }
    >
      <JsonLd data={webPageJsonLd("ContactPage", { name: page.title, description: page.description, path: page.path })} />

      <Section title="Send us a message" id="message" lead="Tell us your dates, how many of you are travelling and what you'd like help with.">
        <div className="max-w-2xl">
          <ContactForm />
        </div>
      </Section>

      {office || showTodos ? (
        <Section title="Where is our office?" id="office">
          {!isTodo(business.address) ? <p className="mb-3">{business.address}</p> : null}
          {office ? (
            <OfficeMap lat={office.lat} lng={office.lng} label={site.name} />
          ) : (
            <TodoChip note="office map location (business.officeCoordinates in lib/site.ts)" />
          )}
        </Section>
      ) : null}

      <Section title="Questions about your personal data?" id="your-data">
        <p className="max-w-prose">
          To see, correct or delete the data we hold about you, or to complain about how we&apos;ve handled it, write to our
          grievance officer. Signed-in travellers can also download or delete their data from{" "}
          <Link href={routes.account} className={link}>
            your account
          </Link>
          . Details are in our{" "}
          <Link href={routes.privacy} className={link}>
            privacy policy
          </Link>
          .
        </p>
        <FactList
          className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]"
          rows={[
            { label: "Grievance officer", value: business.grievanceOfficer },
            {
              label: "Email",
              value: business.grievanceEmail,
              render: (v) => (
                <a href={`mailto:${v}`} className={link}>
                  {v}
                </a>
              ),
            },
          ]}
        />
      </Section>
    </ContentLayout>
  );
}
