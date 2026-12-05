"use client";

import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { useId, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Turnstile, turnstileSiteKey } from "@/components/ui/turnstile";
import { sendContactMessage, type ContactResult } from "@/lib/contact/actions";
import { CONTACT_CONSENT_TEXT } from "@/lib/contact/consent";
import { routes } from "@/lib/routes";

/*
 * "Send us a message" on /contact. Errors are announced (role=alert) and
 * tied to their field (aria-describedby); the success message replaces the
 * form and takes focus so screen-reader users hear it.
 */
export function ContactForm() {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<ContactResult | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const done = useRef<HTMLDivElement>(null);
  const uid = useId();
  const id = (name: string) => `${uid}-${name}`;
  const errorFor = (field: string) => (result?.ok === false && result.field === field ? result.message : null);
  const describedBy = (field: string) => (errorFor(field) ? id("error") : undefined);

  if (result?.ok) {
    return (
      <div ref={done} tabIndex={-1} role="status" className="rounded-xl border bg-lagoon-50 p-5 outline-none">
        <p className="flex items-start gap-2 font-semibold">
          <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" aria-hidden />
          Thanks, your message has been sent.
        </p>
        <p className="mt-1 text-sm text-muted-foreground">We&apos;ll reply by email to the address you gave us.</p>
      </div>
    );
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const text = (name: string) => {
          const v = data.get(name);
          return typeof v === "string" ? v : "";
        };
        startTransition(async () => {
          const res = await sendContactMessage({
            name: text("name"),
            email: text("email"),
            phone: text("phone") || undefined,
            whatsappOptIn: data.get("whatsapp") === "on",
            message: text("message"),
            consent: data.get("consent") === "on",
            sourcePath: routes.contact,
            turnstileToken: token,
          });
          setResult(res);
          if (res.ok) requestAnimationFrame(() => done.current?.focus());
        });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1">
          <label htmlFor={id("name")} className="text-sm font-medium">
            Name
          </label>
          <Input id={id("name")} name="name" required maxLength={100} autoComplete="name" aria-invalid={Boolean(errorFor("name"))} aria-describedby={describedBy("name")} className="h-11" />
        </div>
        <div className="space-y-1">
          <label htmlFor={id("email")} className="text-sm font-medium">
            Email
          </label>
          <Input id={id("email")} name="email" type="email" required maxLength={254} autoComplete="email" aria-invalid={Boolean(errorFor("email"))} aria-describedby={describedBy("email")} className="h-11" />
        </div>
      </div>
      <div className="space-y-1">
        <label htmlFor={id("phone")} className="text-sm font-medium">
          Phone (optional)
        </label>
        <Input id={id("phone")} name="phone" type="tel" maxLength={30} autoComplete="tel" aria-invalid={Boolean(errorFor("phone"))} aria-describedby={describedBy("phone")} className="h-11 sm:max-w-xs" />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="whatsapp" className="size-4 accent-lagoon" /> You can reply on WhatsApp
      </label>
      <div className="space-y-1">
        <label htmlFor={id("message")} className="text-sm font-medium">
          Message
        </label>
        <textarea
          id={id("message")}
          name="message"
          required
          minLength={10}
          maxLength={2000}
          rows={5}
          aria-invalid={Boolean(errorFor("message"))}
          aria-describedby={describedBy("message")}
          className="w-full rounded-lg border bg-white px-3 py-2 text-sm"
          placeholder="Your travel dates, how many of you, and what you'd like help with"
        />
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="consent" required className="mt-0.5 size-4 shrink-0 accent-lagoon" />
        <span>
          {CONTACT_CONSENT_TEXT}{" "}
          <Link href={routes.privacy} className="font-medium text-lagoon-700 underline">
            Privacy policy
          </Link>
        </span>
      </label>
      {turnstileSiteKey ? <Turnstile onToken={setToken} /> : null}
      {result?.ok === false ? (
        <p id={id("error")} role="alert" className="text-sm font-medium text-destructive">
          {result.message}
        </p>
      ) : null}
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Sending…" : "Send message"}
      </Button>
    </form>
  );
}
