import { ChevronDown } from "lucide-react";
import { JsonLd } from "@/components/seo/json-ld";
import { shownFaqs } from "@/lib/content/visible";
import { faqPageJsonLd } from "@/lib/seo/jsonld";
import { Section } from "./section";
import { TodoText } from "./todo-text";

/**
 * FAQs as native <details> (works without JavaScript, and answers are in the
 * HTML for crawlers) plus FAQPage structured data for verified answers only.
 */
export function FaqSection({
  faqs,
  title = "Frequently asked questions",
}: {
  faqs: Array<{ id: string; question: string; answer: string }>;
  title?: string;
}) {
  const shown = shownFaqs(faqs);
  if (shown.length === 0) return null;
  return (
    <Section title={title} id="faqs">
      <div className="divide-y rounded-xl border">
        {shown.map((f, i) => (
          <details key={f.id} className="group px-4 py-3 sm:px-5" open={i < 2}>
            <summary className="flex cursor-pointer list-none items-start justify-between gap-4 py-1 font-semibold text-ink [&::-webkit-details-marker]:hidden">
              <h3 className="text-base">{f.question}</h3>
              <ChevronDown className="mt-1 size-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <p className="mt-2 max-w-prose text-muted-foreground">
              <TodoText value={f.answer} />
            </p>
          </details>
        ))}
      </div>
      <JsonLd data={faqPageJsonLd(faqs)} />
    </Section>
  );
}
