import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AlertTriangle, Copy, Flag, Users } from "lucide-react";
import { AutoApproveForm, DecisionBar, DismissReport, ResponseForm, VerifyForm } from "@/components/admin/moderation-actions";
import { RichText } from "@/components/content/rich-text";
import { RatingStars } from "@/components/reviews/rating-stars";
import { UgcStatusBadge } from "@/components/reviews/status-badge";
import { LoadingBlock } from "@/components/ui/loading";
import { requireRole } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import type { EditablePhoto } from "@/lib/media/ugc";
import {
  getQueueCounts,
  getReportQueue,
  getReviewQueue,
  getStoryQueue,
  type ReviewQueueItem,
  type ScreenSummary,
  type SimilarPost,
  type StoryQueueItem,
} from "@/lib/moderation/queue";
import type { UgcStatus } from "@/lib/reviews/mine";
import { autoApproveSettingSchema, SCREEN_FLAG_LABELS } from "@/lib/reviews/screen-rules";
import { ASPECT_LABELS, REPORT_REASON_LABELS, TRAVELLER_TYPE_LABELS, type Aspect, type ReportReason } from "@/lib/reviews/schema";
import { routes } from "@/lib/routes";
import { getServerSupabase } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

/*
 * /admin/moderation: the review and story queue and the report queue
 * (spec §9). Moderators approve, reject with a reason, or remove; editors
 * reply to approved reviews; admins verify reviews by hand and switch
 * auto-approval on or off. Every decision is audited in the database.
 */

export const metadata: Metadata = { title: "Moderation" };

type Tab = "reviews" | "stories" | "reports";
const STATUSES: UgcStatus[] = ["pending", "approved", "rejected", "removed"];
const REPORT_STATUSES = ["open", "actioned", "dismissed"] as const;

export default function ModerationPage({ searchParams }: PageProps<"/admin/moderation">) {
  return (
    <div className="max-w-5xl">
      <h1 className="text-2xl font-bold">Moderation</h1>
      <Suspense fallback={<LoadingBlock className="mt-6 h-96 w-full" />}>
        <Queue searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Queue({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { roles } = await requireRole(["moderator", "editor"], routes.moderation);
  const sp = await searchParams;
  const tab: Tab = sp.tab === "stories" || sp.tab === "reports" ? sp.tab : "reviews";
  const status = typeof sp.status === "string" ? sp.status : undefined;
  const reportedOnly = sp.reported === "1";
  const isAdmin = roles.includes("admin");
  const canModerate = isAdmin || roles.includes("moderator");
  const canRespond = isAdmin || roles.includes("editor");

  const supabase = (await getServerSupabase())!;
  const counts = await getQueueCounts(supabase);

  const tabLink = (t: Tab, label: string, n: number) => (
    <Link
      key={t}
      href={`${routes.moderation}?tab=${t}`}
      aria-current={tab === t ? "page" : undefined}
      className={cn("rounded-lg px-3 py-1.5 text-sm font-semibold", tab === t ? "bg-ink text-white" : "bg-white hover:bg-muted")}
    >
      {label}
      {n > 0 ? <span className="ml-1.5 rounded-full bg-coral px-1.5 text-xs text-white">{n}</span> : null}
    </Link>
  );

  return (
    <div className="mt-4 space-y-5">
      <nav className="flex flex-wrap gap-2" aria-label="Queues">
        {tabLink("reviews", "Reviews", counts.reviews)}
        {tabLink("stories", "Stories", counts.stories)}
        {tabLink("reports", "Reports", counts.reports)}
      </nav>
      {tab === "reports" ? (
        <Reports status={REPORT_STATUSES.find((s) => s === status) ?? "open"} canModerate={canModerate} />
      ) : (
        <Posts
          tab={tab}
          status={STATUSES.find((s) => s === status) ?? "pending"}
          reportedOnly={reportedOnly}
          canModerate={canModerate}
          canRespond={canRespond}
          isAdmin={isAdmin}
        />
      )}
      {isAdmin ? <AutoApprove /> : null}
    </div>
  );
}

function StatusFilter({ tab, current, statuses }: { tab: Tab; current: string; statuses: readonly string[] }) {
  return (
    <div className="flex flex-wrap gap-1 text-sm">
      {statuses.map((s) => (
        <Link
          key={s}
          href={`${routes.moderation}?tab=${tab}&status=${s}`}
          aria-current={current === s ? "page" : undefined}
          className={cn("rounded-full border px-3 py-1 capitalize", current === s ? "border-lagoon bg-lagoon-50 text-lagoon-700" : "bg-white hover:bg-muted")}
        >
          {s}
        </Link>
      ))}
    </div>
  );
}

async function Posts({
  tab,
  status,
  reportedOnly,
  canModerate,
  canRespond,
  isAdmin,
}: {
  tab: "reviews" | "stories";
  status: UgcStatus;
  reportedOnly: boolean;
  canModerate: boolean;
  canRespond: boolean;
  isAdmin: boolean;
}) {
  const supabase = (await getServerSupabase())!;
  const items = tab === "reviews" ? await getReviewQueue(supabase, status, reportedOnly) : await getStoryQueue(supabase, status, reportedOnly);
  return (
    <>
      <StatusFilter tab={tab} current={status} statuses={STATUSES} />
      {items.length === 0 ? (
        <p className="rounded-xl border bg-white p-6 text-muted-foreground">Nothing here.</p>
      ) : (
        <ul className="space-y-4">
          {items.map((item) => (
            <li key={item.id} className="rounded-xl border bg-white p-5">
              {item.kind === "review" ? (
                <ReviewItem item={item} canModerate={canModerate} canRespond={canRespond} isAdmin={isAdmin} />
              ) : (
                <StoryItem item={item} canModerate={canModerate} />
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Meta({ item, about }: { item: ReviewQueueItem | StoryQueueItem; about: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <p>
        {about}
        <span className="text-muted-foreground">
          {" "}
          · by{" "}
          {item.author ? (
            <Link href={routes.traveller(item.author.username)} className="underline">
              {item.author.displayName}
            </Link>
          ) : (
            "unknown"
          )}{" "}
          · {formatDate(item.createdAt)}
          {item.editedAt ? ` · edited ${formatDate(item.editedAt)}` : ""}
        </span>
      </p>
      <span className="flex items-center gap-2">
        {item.reportCount > 0 ? (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-destructive">
            <Flag className="size-3.5" aria-hidden /> {item.reportCount} {item.reportCount === 1 ? "report" : "reports"}
          </span>
        ) : null}
        <UgcStatusBadge status={item.status} />
      </span>
    </div>
  );
}

function ScreenPanel({ screen, similar, kind }: { screen: ScreenSummary; similar: SimilarPost[]; kind: "review" | "story" }) {
  const risk = screen.risk;
  return (
    <div className="space-y-1.5 rounded-lg bg-muted/50 p-3 text-sm">
      <p className="flex flex-wrap items-center gap-1.5">
        <span className="font-semibold">Pre-screen:</span>
        {screen.flags.length ? (
          screen.flags.map((f) => (
            <span key={f} className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
              {SCREEN_FLAG_LABELS[f]}
            </span>
          ))
        ) : (
          <span className="text-muted-foreground">no flags</span>
        )}
        {risk != null ? (
          <span className={cn("text-xs", risk >= 0.5 ? "font-semibold text-destructive" : "text-muted-foreground")}>
            risk {Math.round(risk * 100)}%
          </span>
        ) : null}
        <span className="text-xs text-muted-foreground">AI: {screen.ai}</span>
      </p>
      {screen.notes.length ? (
        <ul className="list-disc pl-5 text-xs text-muted-foreground">
          {screen.notes.slice(0, 6).map((n, i) => (
            <li key={i}>{n}</li>
          ))}
        </ul>
      ) : null}
      {similar.length ? (
        <p className="flex items-start gap-1.5 text-xs">
          <Copy className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span>
            Similar {kind === "review" ? "reviews" : "stories"}:{" "}
            {similar
              .map((s) => `${Math.round(s.similarity * 100)}% (${s.sameAuthor ? "same author" : "different author"}, ${s.status})`)
              .join("; ")}
          </span>
        </p>
      ) : null}
      {screen.ipAccounts > 1 ? (
        <p className="flex items-center gap-1.5 text-xs font-semibold text-destructive">
          <Users className="size-3.5" aria-hidden />
          {screen.ipAccounts} accounts have posted from the same network in the last 90 days. Check for sock puppets.
        </p>
      ) : null}
      <p className="text-xs text-muted-foreground">
        Author history: {screen.authorApproved} approved, {screen.authorRejected} rejected or removed.
      </p>
    </div>
  );
}

function Photos({ photos }: { photos: EditablePhoto[] }) {
  if (!photos.length) return null;
  return (
    <ul className="grid grid-cols-3 gap-2 sm:grid-cols-6">
      {photos.map((p) => (
        <li key={p.id}>
          <a href={p.url} target="_blank" rel="noopener noreferrer">
            {/* Signed URLs of private uploads: next/image can't optimise these. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.url} alt={p.alt} className="aspect-square w-full rounded object-cover" />
          </a>
          {p.caption ? <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{p.caption}</p> : null}
        </li>
      ))}
    </ul>
  );
}

function ReviewItem({ item, canModerate, canRespond, isAdmin }: { item: ReviewQueueItem; canModerate: boolean; canRespond: boolean; isAdmin: boolean }) {
  return (
    <article className="space-y-3">
      <Meta
        item={item}
        about={
          item.targetUrl ? (
            <Link href={item.targetUrl} className="font-semibold text-lagoon-700 hover:underline">
              {item.targetName}
            </Link>
          ) : (
            <span className="font-semibold">{item.targetName}</span>
          )
        }
      />
      <ScreenPanel screen={item.screen} similar={item.similar} kind="review" />
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <RatingStars value={item.rating} />
          <h2 className="font-semibold">{item.title}</h2>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          Visited {item.visitedMonth} · {TRAVELLER_TYPE_LABELS[item.travellerType]}
          {Object.entries(item.aspects).map(([a, v]) => ` · ${ASPECT_LABELS[a as Aspect]} ${v}/5`)}
        </p>
        <p className="mt-2 text-sm whitespace-pre-line">{item.body}</p>
        {item.tips ? (
          <p className="mt-2 text-sm whitespace-pre-line">
            <strong>Tips:</strong> {item.tips}
          </p>
        ) : null}
      </div>
      <Photos photos={item.photos} />
      {item.rejectionReason && item.status !== "approved" ? (
        <p className="text-sm text-muted-foreground">
          <strong>Reason given:</strong> {item.rejectionReason}
        </p>
      ) : null}
      <DecisionBar kind="review" id={item.id} status={item.status} canModerate={canModerate} />
      {item.status === "approved" && canRespond ? <ResponseForm reviewId={item.id} current={item.response} /> : null}
      {isAdmin ? <VerifyForm reviewId={item.id} verification={item.verification} note={item.screen.verificationNote} /> : null}
    </article>
  );
}

function StoryItem({ item, canModerate }: { item: StoryQueueItem; canModerate: boolean }) {
  return (
    <article className="space-y-3">
      <Meta
        item={item}
        about={
          item.status === "approved" ? (
            <Link href={routes.story(item.slug)} className="font-semibold text-lagoon-700 hover:underline">
              Story
            </Link>
          ) : (
            <span className="font-semibold">Story</span>
          )
        }
      />
      <ScreenPanel screen={item.screen} similar={item.similar} kind="story" />
      <h2 className="text-lg font-semibold">{item.title}</h2>
      {item.excerpt ? <p className="text-sm text-muted-foreground">{item.excerpt}</p> : null}
      <p className="text-xs text-muted-foreground">
        {item.places.length ? `Places: ${item.places.join(", ")}` : "No places linked"}
        {item.tripStart ? ` · Trip ${item.tripStart}${item.tripEnd ? ` to ${item.tripEnd}` : ""}` : ""}
        {item.hasTrip ? " · Links a saved itinerary" : ""}
      </p>
      {item.cover ? <Photos photos={[item.cover]} /> : null}
      <details className="rounded-lg border p-3" open={item.status === "pending"}>
        <summary className="cursor-pointer text-sm font-semibold">Story text</summary>
        <RichText doc={item.body} ugc className="mt-2 text-sm" />
      </details>
      <Photos photos={item.photos} />
      {item.rejectionReason && item.status !== "approved" ? (
        <p className="text-sm text-muted-foreground">
          <strong>Reason given:</strong> {item.rejectionReason}
        </p>
      ) : null}
      <DecisionBar kind="story" id={item.id} status={item.status} canModerate={canModerate} />
    </article>
  );
}

async function Reports({ status, canModerate }: { status: (typeof REPORT_STATUSES)[number]; canModerate: boolean }) {
  const supabase = (await getServerSupabase())!;
  const reports = await getReportQueue(supabase, status);
  return (
    <>
      <StatusFilter tab="reports" current={status} statuses={REPORT_STATUSES} />
      {reports.length === 0 ? (
        <p className="rounded-xl border bg-white p-6 text-muted-foreground">No reports.</p>
      ) : (
        <ul className="space-y-3">
          {reports.map((r) => (
            <li key={r.id} className="space-y-2 rounded-xl border bg-white p-4 text-sm">
              <p className="flex flex-wrap items-center gap-2">
                <AlertTriangle className="size-4 text-destructive" aria-hidden />
                <strong>{REPORT_REASON_LABELS[r.reason as ReportReason] ?? r.reason}</strong>
                <span className="text-muted-foreground">· {formatDate(r.createdAt)}</span>
              </p>
              {r.details ? <p className="whitespace-pre-line">&ldquo;{r.details}&rdquo;</p> : null}
              {r.content ? (
                <div className="rounded-lg bg-muted/50 p-3">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">
                      {r.content.kind === "review" ? `Review of ${r.content.targetName}` : "Story"}: {r.content.title}
                    </span>
                    <UgcStatusBadge status={r.content.status} />
                  </p>
                  {r.content.kind === "review" ? <p className="mt-1 line-clamp-3">{r.content.body}</p> : null}
                  {r.content.kind === "story" && r.content.status === "approved" ? (
                    <Link href={routes.story(r.content.slug)} className="text-lagoon-700 underline">
                      Open the story
                    </Link>
                  ) : null}
                </div>
              ) : (
                <p className="text-muted-foreground">The reported post has been deleted.</p>
              )}
              {r.resolutionNote ? <p className="text-muted-foreground">Note: {r.resolutionNote}</p> : null}
              {status === "open" && canModerate ? (
                <div className="flex flex-wrap items-start gap-3">
                  <DismissReport id={r.id} />
                  {r.content && r.content.status !== "removed" ? (
                    <DecisionBar kind={r.content.kind} id={r.content.id} status={r.content.status} canModerate />
                  ) : null}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

async function AutoApprove() {
  const supabase = (await getServerSupabase())!;
  const { data } = await supabase.from("site_settings").select("value").eq("key", "auto_approve").maybeSingle();
  const rule = autoApproveSettingSchema.parse(data?.value ?? {});
  return (
    <details className="rounded-xl border bg-white p-4">
      <summary className="cursor-pointer font-semibold">Auto-approval {rule.enabled ? "(on)" : "(off)"}</summary>
      <p className="mt-2 text-sm text-muted-foreground">
        When on, a new or edited post skips the queue only if its author&apos;s trust level is at least the minimum (trust
        rises by one for each approved post, up to 5), the AI check ran, and the pre-screen found no flags and low risk.
        Everything else still waits here.
      </p>
      <div className="mt-3">
        <AutoApproveForm enabled={rule.enabled} minTrustLevel={Math.min(5, Math.max(1, rule.min_trust_level))} />
      </div>
    </details>
  );
}
