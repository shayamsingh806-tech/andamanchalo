import Link from "next/link";
import { CalendarPlus } from "lucide-react";
import { getWhatsappNumber } from "@/lib/data/settings";
import { routes } from "@/lib/routes";
import { site, whatsappLink } from "@/lib/site";

/**
 * Sticky CTA (spec §4 block 15): "Plan my trip" plus a WhatsApp enquiry when a
 * number is configured. A bar at the bottom on phones, a card in the sidebar
 * on desktop. Plain links: works without JavaScript.
 */
export async function StickyCta({ context, plannerQuery }: { context: string; plannerQuery?: string }) {
  const wa = whatsappLink(
    await getWhatsappNumber(),
    `Hi ${site.name}, I'm planning a trip and have a question about ${context}.`,
  );
  const planner = plannerQuery ? `${routes.itineraryBuilder}?${plannerQuery}` : routes.itineraryBuilder;
  return (
    <>
      {/* Desktop: sticky sidebar card */}
      <aside aria-label="Plan your trip" className="sticky top-24 hidden rounded-2xl border bg-white p-5 shadow-sm lg:block">
        <p className="font-heading text-lg font-semibold">Planning a trip to {context}?</p>
        <p className="mt-1 text-sm text-muted-foreground">Get a day-by-day plan with ferry buffers built in.</p>
        <Link
          href={planner}
          className="mt-4 flex items-center justify-center gap-2 rounded-full bg-primary px-4 py-2.5 font-semibold text-primary-foreground hover:bg-lagoon-700"
        >
          <CalendarPlus className="size-4" aria-hidden /> Plan my trip
        </Link>
        {wa && (
          <a
            href={wa}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 flex items-center justify-center rounded-full border border-whatsapp px-4 py-2.5 text-sm font-semibold text-ink hover:bg-whatsapp/10"
          >
            Ask on WhatsApp
          </a>
        )}
      </aside>
      {/* Mobile: bottom bar (leaves room for the WhatsApp button) */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-white/95 p-3 pr-20 backdrop-blur lg:hidden">
        <Link
          href={planner}
          className="flex items-center justify-center gap-2 rounded-full bg-primary px-4 py-2.5 font-semibold text-primary-foreground"
        >
          <CalendarPlus className="size-4" aria-hidden /> Plan my trip
        </Link>
      </div>
    </>
  );
}
