import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { UgcStatusBadge } from "@/components/reviews/status-badge";
import { LoadingBlock } from "@/components/ui/loading";
import { requireUser } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import { routes } from "@/lib/routes";
import { getMyStories } from "@/lib/stories/mine";

export const metadata: Metadata = { title: "My stories" };

export default function MyStoriesPage() {
  return (
    <div className="container-page max-w-3xl py-12">
      <p className="text-sm">
        <Link href={routes.account} className="text-lagoon-700 hover:underline">
          My account
        </Link>
      </p>
      <div className="mt-1 flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-3xl font-bold">My stories</h1>
        <Link href={routes.writeStory()} className="inline-flex h-10 items-center rounded-lg bg-lagoon px-4 font-semibold text-white hover:bg-lagoon-700">
          Write a story
        </Link>
      </div>
      <Suspense fallback={<LoadingBlock className="mt-6 h-40 w-full" />}>
        <Stories />
      </Suspense>
    </div>
  );
}

async function Stories() {
  await requireUser(routes.myStories);
  const stories = await getMyStories();
  if (!stories.length) {
    return (
      <p className="mt-6 rounded-xl border p-6 text-muted-foreground">
        You haven&apos;t written a story yet.{" "}
        <Link href={routes.writeStory()} className="font-semibold text-lagoon-700 hover:underline">
          Share your Andaman trip
        </Link>{" "}
        to help other travellers plan theirs.
      </p>
    );
  }
  return (
    <ul className="mt-6 space-y-4">
      {stories.map((s) => (
        <li key={s.id} className="rounded-xl border p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">
              {s.status === "approved" ? (
                <Link href={routes.story(s.slug)} className="text-lagoon-700 hover:underline">
                  {s.title}
                </Link>
              ) : (
                s.title
              )}
            </h2>
            <UgcStatusBadge status={s.status} />
          </div>
          {s.excerpt ? <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{s.excerpt}</p> : null}
          {(s.status === "rejected" || s.status === "removed") && s.rejectionReason ? (
            <p className="mt-2 rounded-lg bg-destructive/5 p-3 text-sm">
              <strong>Moderator&apos;s note:</strong> {s.rejectionReason}
            </p>
          ) : null}
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <span>Updated {formatDate(s.updatedAt)}</span>
            {s.status !== "removed" ? (
              <Link href={routes.writeStory(s.id)} className="font-semibold text-lagoon-700 hover:underline">
                Edit
              </Link>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}
