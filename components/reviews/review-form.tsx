"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Turnstile, turnstileSiteKey } from "@/components/ui/turnstile";
import { deleteReview, submitReview } from "@/lib/reviews/actions";
import type { MyReview } from "@/lib/reviews/mine";
import {
  ASPECT_LABELS,
  REVIEW_LIMITS,
  TRAVELLER_TYPE_LABELS,
  TRAVELLER_TYPES,
  type Aspect,
  type ReviewTarget,
  type TravellerType,
} from "@/lib/reviews/schema";
import { routes } from "@/lib/routes";
import { keptPhotos, photoPayload, PhotoUploader, type PhotoDraft } from "./photo-uploader";
import { RatingInput } from "./rating-input";

/*
 * Write or edit a review (spec §9). One review per traveller per item: when
 * one exists the form edits it, and the edit goes back to moderation. The
 * server action validates everything again; this form only helps.
 */

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function nowIst() {
  const d = new Date(Date.now() + 5.5 * 3600_000);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 };
}

export function ReviewForm({
  target,
  targetName,
  targetUrl,
  aspects,
  userId,
  existing,
}: {
  target: ReviewTarget;
  targetName: string;
  targetUrl: string;
  aspects: readonly Aspect[];
  userId: string;
  existing: MyReview | null;
}) {
  const router = useRouter();
  const today = nowIst();
  const [rating, setRating] = useState<number | null>(existing?.rating ?? null);
  const [aspectValues, setAspectValues] = useState<Partial<Record<Aspect, number | null>>>(existing?.aspects ?? {});
  const [title, setTitle] = useState(existing?.title ?? "");
  const [body, setBody] = useState(existing?.body ?? "");
  const [tips, setTips] = useState(existing?.tips ?? "");
  const [year, setYear] = useState(existing ? Number(existing.visitedMonth.slice(0, 4)) : today.year);
  const [month, setMonth] = useState<number | null>(existing ? Number(existing.visitedMonth.slice(5, 7)) : null);
  const [travellerType, setTravellerType] = useState<TravellerType | "">(existing?.travellerType ?? "");
  const [photos, setPhotos] = useState<PhotoDraft[]>(() => keptPhotos(existing?.photos ?? []));
  const [uploading, setUploading] = useState(0);
  const [token, setToken] = useState<string | null>(null);
  const [turnstileKey, setTurnstileKey] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<{ message: string; field?: string } | null>(null);
  const [done, setDone] = useState<{ photosSkipped: number } | null>(null);

  const years = Array.from({ length: 16 }, (_, i) => today.year - i);
  const bodyLeft = REVIEW_LIMITS.bodyMin - body.trim().length;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!rating) return setError({ message: "Choose an overall rating.", field: "rating" });
    if (!month) return setError({ message: "Choose the month you visited.", field: "visitedMonth" });
    if (year === today.year && month > today.month) {
      return setError({ message: "The month you visited can't be in the future.", field: "visitedMonth" });
    }
    if (!travellerType) return setError({ message: "Tell us who you travelled with.", field: "travellerType" });

    setPending(true);
    const result = await submitReview({
      target,
      rating,
      aspects: Object.fromEntries(aspects.map((a) => [a, aspectValues[a] ?? null])),
      title,
      body,
      tips: tips || undefined,
      visitedMonth: `${year}-${String(month).padStart(2, "0")}`,
      travellerType,
      ...photoPayload(photos),
      turnstileToken: token,
    });
    setPending(false);
    if (result.ok) {
      setDone({ photosSkipped: result.photosSkipped });
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    // Turnstile tokens work once: get a fresh one for the next attempt.
    setToken(null);
    setTurnstileKey((k) => k + 1);
    setError({ message: result.message, field: result.field });
  }

  async function onDelete() {
    if (!existing || !window.confirm("Delete your review? This can't be undone.")) return;
    setPending(true);
    const result = await deleteReview(existing.id);
    setPending(false);
    if (result.ok) {
      router.push(routes.myReviews);
      return;
    }
    setError({ message: result.message });
  }

  if (done) {
    return (
      <div className="rounded-2xl border bg-lagoon-50/50 p-6" role="status">
        <p className="flex items-start gap-2 text-lg font-semibold text-ink">
          <CheckCircle2 className="mt-1 size-5 shrink-0 text-success" aria-hidden />
          Thank you! Your review is with our moderators.
        </p>
        <p className="mt-2 text-muted-foreground">
          We read every review before it&apos;s published and we&apos;ll email you when
          it&apos;s live. You can edit it from My reviews in the meantime.
        </p>
        {done.photosSkipped > 0 ? (
          <p className="mt-2 text-sm text-destructive">
            {done.photosSkipped === 1 ? "One photo" : `${done.photosSkipped} photos`} couldn&apos;t be saved. You can add
            them again by editing your review.
          </p>
        ) : null}
        <div className="mt-4 flex flex-wrap gap-3">
          <Button asChild>
            <Link href={targetUrl}>Back to {targetName}</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href={routes.myReviews}>My reviews</Link>
          </Button>
        </div>
      </div>
    );
  }

  const invalid = (field: string) => error?.field === field || undefined;

  return (
    <form onSubmit={onSubmit} className="space-y-7" noValidate>
      {existing?.status === "rejected" && existing.rejectionReason ? (
        <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm">
          <p className="font-semibold">Our moderators couldn&apos;t publish this review</p>
          <p className="mt-1">{existing.rejectionReason}</p>
          <p className="mt-1 text-muted-foreground">Edit it below and send it again.</p>
        </div>
      ) : existing ? (
        <p className="rounded-lg bg-muted p-3 text-sm">
          You&apos;re editing your review. Saving changes sends it back to our moderators
          {existing.status === "approved" ? ", and it's hidden until they approve it again" : ""}.
        </p>
      ) : null}

      <RatingInput legend={`How would you rate ${targetName}?`} value={rating} onChange={setRating} invalid={!!invalid("rating")} />

      {aspects.length ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {aspects.map((a) => (
            <RatingInput
              key={a}
              legend={ASPECT_LABELS[a]}
              size="sm"
              optional
              value={aspectValues[a] ?? null}
              onChange={(v) => setAspectValues((s) => ({ ...s, [a]: v }))}
            />
          ))}
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <fieldset aria-invalid={invalid("visitedMonth")}>
          <legend className="font-medium">When did you visit?</legend>
          <div className="mt-1 flex gap-2">
            <label className="flex-1">
              <span className="sr-only">Month</span>
              <select
                value={month ?? ""}
                onChange={(e) => setMonth(e.target.value ? Number(e.target.value) : null)}
                className="h-10 w-full rounded-lg border bg-white px-2"
              >
                <option value="">Month</option>
                {MONTHS.map((m, i) => (
                  <option key={m} value={i + 1} disabled={year === today.year && i + 1 > today.month}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="sr-only">Year</span>
              <select value={year} onChange={(e) => setYear(Number(e.target.value))} className="h-10 rounded-lg border bg-white px-2">
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </fieldset>
        <label className="block">
          <span className="font-medium">Who did you travel with?</span>
          <select
            value={travellerType}
            onChange={(e) => setTravellerType(e.target.value as TravellerType)}
            aria-invalid={invalid("travellerType")}
            className="mt-1 h-10 w-full rounded-lg border bg-white px-2"
          >
            <option value="">Choose one</option>
            {TRAVELLER_TYPES.map((t) => (
              <option key={t} value={t}>
                {TRAVELLER_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="block">
        <span className="font-medium">Title</span>
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={REVIEW_LIMITS.titleMax}
          placeholder="Sum up your visit in a few words"
          aria-invalid={invalid("title")}
          className="mt-1 h-10"
        />
      </label>

      <label className="block">
        <span className="font-medium">Your review</span>
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={7}
          maxLength={REVIEW_LIMITS.bodyMax}
          aria-invalid={invalid("body")}
          aria-describedby="review-body-help"
          placeholder="What was it like? What should other travellers know?"
          className="mt-1 w-full rounded-lg border px-3 py-2"
        />
        <span id="review-body-help" className="mt-1 block text-xs text-muted-foreground">
          {bodyLeft > 0 ? `At least ${bodyLeft} more characters.` : `${body.trim().length} characters`}
        </span>
      </label>

      <label className="block">
        <span className="font-medium">
          Tips for other travellers <span className="font-normal text-muted-foreground">(optional)</span>
        </span>
        <textarea
          value={tips}
          onChange={(e) => setTips(e.target.value)}
          rows={3}
          maxLength={REVIEW_LIMITS.tipsMax}
          placeholder="Best time of day, what to bring, what to skip…"
          className="mt-1 w-full rounded-lg border px-3 py-2"
        />
      </label>

      <PhotoUploader
        userId={userId}
        photos={photos}
        setPhotos={setPhotos}
        max={REVIEW_LIMITS.photos}
        onUploadingChange={setUploading}
        hint="Photos from approved reviews may also appear in this page's traveller photo gallery, credited to you."
      />

      <div className="rounded-lg bg-muted/60 p-4 text-sm">
        <p className="font-semibold">Before you post</p>
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-muted-foreground">
          <li>Write about your own visit. Good and bad experiences are both welcome; we never reject a review for being negative.</li>
          <li>Leave out phone numbers, email addresses, links and other people&apos;s personal details.</li>
          <li>Our moderators read every review before it&apos;s published.</li>
        </ul>
      </div>

      {turnstileSiteKey ? <Turnstile key={turnstileKey} onToken={setToken} /> : null}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error.message}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="lg" className="h-11 px-6" disabled={pending || uploading > 0}>
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
          {uploading > 0 ? "Uploading photos…" : existing ? "Save changes" : "Post review"}
        </Button>
        {existing ? (
          <Button type="button" variant="destructive" size="lg" className="h-11" onClick={onDelete} disabled={pending}>
            Delete review
          </Button>
        ) : null}
      </div>
    </form>
  );
}
