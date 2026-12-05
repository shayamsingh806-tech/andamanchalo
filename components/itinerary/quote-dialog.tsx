"use client";

import { CheckCircle2, MessageCircle } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { publicEnv } from "@/lib/env";
import { requestQuote, type QuoteResult } from "@/lib/itinerary/quote";
import { QUOTE_CONSENT_TEXT } from "@/lib/itinerary/quote-consent";
import type { TripInputs, TripPlan } from "@/lib/itinerary/schema";
import { routes } from "@/lib/routes";

/*
 * "Get this trip quoted": a short form that saves a lead and notifies the
 * team, then offers WhatsApp with the trip filled in. Turnstile runs only
 * when a site key is configured.
 */

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, options: { sitekey: string; callback: (token: string) => void; "expired-callback"?: () => void }) => string;
      remove: (id: string) => void;
    };
  }
}

const TURNSTILE_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

function Turnstile({ siteKey, onToken }: { siteKey: string; onToken: (token: string | null) => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let widget: string | null = null;
    let cancelled = false;
    const render = () => {
      if (cancelled || !box.current || !window.turnstile) return;
      widget = window.turnstile.render(box.current, {
        sitekey: siteKey,
        callback: (token) => onToken(token),
        "expired-callback": () => onToken(null),
      });
    };
    if (window.turnstile) {
      render();
    } else {
      let script = document.querySelector<HTMLScriptElement>(`script[src="${TURNSTILE_SRC}"]`);
      if (!script) {
        script = document.createElement("script");
        script.src = TURNSTILE_SRC;
        script.async = true;
        document.head.appendChild(script);
      }
      script.addEventListener("load", render);
    }
    return () => {
      cancelled = true;
      if (widget && window.turnstile) window.turnstile.remove(widget);
    };
  }, [siteKey, onToken]);
  return <div ref={box} className="min-h-16" />;
}

export function QuoteDialog({
  open,
  onOpenChange,
  inputs,
  plan,
  tripId,
  shareUrl,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  inputs: TripInputs;
  plan: TripPlan;
  tripId: string | null;
  shareUrl: string | null;
}) {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<QuoteResult | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const formId = useId();
  const siteKey = publicEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  const done = result?.ok === true;

  const submit = (form: HTMLFormElement) => {
    const data = new FormData(form);
    const text = (name: string) => {
      const v = data.get(name);
      return typeof v === "string" ? v : "";
    };
    startTransition(async () => {
      const res = await requestQuote({
        name: text("name"),
        email: text("email"),
        phone: text("phone") || undefined,
        whatsappOptIn: data.get("whatsapp") === "on",
        message: text("message") || undefined,
        consent: data.get("consent") === "on",
        inputs,
        plan,
        tripId,
        shareUrl,
        sourcePath: routes.itineraryBuilder,
        turnstileToken: token,
      });
      setResult(res);
    });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next && done) setResult(null);
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{done ? "Thanks, we've got your trip" : "Get this trip quoted"}</DialogTitle>
          <DialogDescription>
            {done
              ? "Our team will look at your plan and get back to you."
              : "Tell us how to reach you. We'll check availability and send a quote for this plan. There's no obligation to book."}
          </DialogDescription>
        </DialogHeader>

        {done ? (
          <div className="space-y-4">
            <p className="flex items-start gap-2 text-sm">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
              {result.saved
                ? "Your request has been sent."
                : "We couldn't record your request automatically. Please send it on WhatsApp so it reaches us."}
            </p>
            {result.whatsappUrl ? (
              <Button asChild size="lg" className="w-full bg-whatsapp text-white hover:bg-whatsapp/90">
                <a href={result.whatsappUrl} target="_blank" rel="noopener noreferrer">
                  <MessageCircle /> Send the trip on WhatsApp too
                </a>
              </Button>
            ) : null}
          </div>
        ) : (
          <form
            id={formId}
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              submit(e.currentTarget);
            }}
          >
            <label className="block text-sm font-medium">
              Name
              <Input name="name" required maxLength={100} autoComplete="name" className="mt-1 h-10" aria-invalid={result?.ok === false && result.field === "name"} />
            </label>
            <label className="block text-sm font-medium">
              Email
              <Input name="email" type="email" required maxLength={254} autoComplete="email" className="mt-1 h-10" aria-invalid={result?.ok === false && result.field === "email"} />
            </label>
            <label className="block text-sm font-medium">
              Phone (optional)
              <Input name="phone" type="tel" maxLength={30} autoComplete="tel" className="mt-1 h-10" aria-invalid={result?.ok === false && result.field === "phone"} />
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="whatsapp" className="size-4 accent-lagoon" /> You can contact me on WhatsApp
            </label>
            <label className="block text-sm font-medium">
              Anything else? (optional)
              <textarea name="message" maxLength={2000} rows={3} className="mt-1 w-full rounded-lg border px-2.5 py-1.5 text-sm" placeholder="Hotel preferences, flights booked, celebrations…" />
            </label>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="consent" required className="mt-0.5 size-4 shrink-0 accent-lagoon" />
              <span>
                {QUOTE_CONSENT_TEXT}{" "}
                <Link href={routes.privacy} className="underline" target="_blank">
                  Privacy policy
                </Link>
              </span>
            </label>
            {siteKey ? <Turnstile siteKey={siteKey} onToken={setToken} /> : null}
            {result?.ok === false ? (
              <p role="alert" className="text-sm text-destructive">
                {result.message}
              </p>
            ) : null}
            <Button type="submit" size="lg" className="w-full" disabled={pending}>
              {pending ? "Sending…" : "Send my trip for a quote"}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
