"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { deleteContent, setStatus } from "@/lib/admin/actions";
import { STATUS_LABELS, type ContentType } from "@/lib/admin/entities";
import { formatDate } from "@/lib/format";
import { routes } from "@/lib/routes";
import type { Enums } from "@/lib/supabase/database.types";
import { StatusLine, useAdminAction } from "../form-bits";

type Status = Enums<"content_status">;

/*
 * The Publishing tab: move a page between draft, review, published and
 * archived; mark a significant update (a new "Updated" date on the page);
 * admins can delete for good.
 */
export function PublishPanel({
  type,
  id,
  name,
  status,
  publishedAt,
  updatedAt,
  contentUpdatedAt,
  path,
  isAdmin,
}: {
  type: ContentType;
  id: string;
  name: string;
  status: Status;
  publishedAt: string | null;
  updatedAt: string;
  contentUpdatedAt: string | null;
  path: string | null;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const [significant, setSignificant] = useState(false);
  const { pending, status: line, run } = useAdminAction();
  const remove = useAdminAction();

  const go = (to: Status, label: string) => run(() => setStatus(type, id, { status: to, significantUpdate: significant }), { success: label });

  if (type === "author") {
    const active = status === "published";
    return (
      <div className="max-w-xl space-y-4">
        <p className="text-sm">
          This author is <strong>{active ? "active" : "inactive"}</strong>.{" "}
          {active ? "Their profile page is live and they can be chosen as a byline." : "Their profile page is hidden."}
        </p>
        <button
          type="button"
          disabled={pending}
          onClick={() => go(active ? "archived" : "published", active ? "Deactivated." : "Activated.")}
          className="rounded-lg border bg-white px-4 py-2 text-sm font-semibold hover:bg-muted disabled:opacity-50"
        >
          {active ? "Deactivate" : "Activate"}
        </button>
        <StatusLine status={line} />
        {isAdmin ? <DeleteZone name={name} detail="Removes the author for good; pages they wrote or checked lose that byline. Deactivating is usually better." pending={remove.pending} status={remove.status} onDelete={() => remove.run(() => deleteContent(type, id), { refresh: false, onOk: () => router.push(routes.adminContent(type)) })} /> : null}
      </div>
    );
  }

  const actions: Array<{ to: Status; label: string; done: string; primary?: boolean }> = [
    { to: "published", label: status === "published" ? "Republish" : "Publish", done: "Published.", primary: true },
    { to: "in_review", label: "Send for review", done: "Sent for review." },
    { to: "draft", label: status === "published" ? "Unpublish (back to draft)" : "Back to draft", done: "Moved to drafts." },
    { to: "archived", label: "Archive", done: "Archived." },
  ];

  return (
    <div className="max-w-2xl space-y-6">
      <dl className="grid gap-3 rounded-xl border bg-white p-4 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-muted-foreground">Status</dt>
          <dd className="font-semibold">{STATUS_LABELS[status]}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Address</dt>
          <dd>
            {path ? (
              status === "published" ? (
                <Link href={path} className="font-medium text-lagoon-700 underline" target="_blank" rel="noopener">
                  {path}
                </Link>
              ) : (
                <span>{path} (not live)</span>
              )
            ) : (
              "No page of its own"
            )}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">First published</dt>
          <dd>{publishedAt ? formatDate(publishedAt) : "Not yet"}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Last significant update</dt>
          <dd>{contentUpdatedAt ? formatDate(contentUpdatedAt) : "None"}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Last saved</dt>
          <dd>{formatDate(updatedAt)}</dd>
        </div>
      </dl>

      <div className="space-y-3">
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={significant} onChange={(e) => setSignificant(e.target.checked)} />
          <span>
            <span className="font-medium">This is a significant update</span>
            <span className="block text-xs text-muted-foreground">
              Shows a new &ldquo;Updated&rdquo; date on the page. Use it for new or changed facts, not typo fixes.
            </span>
          </span>
        </label>
        <div className="flex flex-wrap gap-2">
          {actions
            .filter((a) => a.to !== status || a.to === "published")
            .map((a) => (
              <button
                key={a.to}
                type="button"
                disabled={pending || (a.to === "published" && status === "published" && !significant)}
                onClick={() => go(a.to, a.done)}
                className={
                  a.primary
                    ? "rounded-lg bg-lagoon-700 px-4 py-2 text-sm font-semibold text-white hover:bg-lagoon disabled:opacity-50"
                    : "rounded-lg border bg-white px-4 py-2 text-sm font-semibold hover:bg-muted disabled:opacity-50"
                }
              >
                {a.label}
              </button>
            ))}
        </div>
        {status === "published" ? (
          <p className="text-xs text-muted-foreground">Saved edits go live straight away; republish only to record a significant update.</p>
        ) : null}
        <StatusLine status={line} />
      </div>

      {isAdmin ? (
        <DeleteZone
          name={name}
          detail="Removes the page and everything attached to it for good: fact blocks, FAQs, and the traveller reviews and stories about it. A page that still has pages under it, or stops in a sample itinerary, can't be deleted. Archiving is usually better."
          pending={remove.pending}
          status={remove.status}
          onDelete={() => remove.run(() => deleteContent(type, id), { refresh: false, onOk: () => router.push(routes.adminContent(type)) })}
        />
      ) : (
        <p className="text-xs text-muted-foreground">Only admins can delete pages. Archive it to take it off the site.</p>
      )}
    </div>
  );
}

function DeleteZone({
  name,
  detail,
  pending,
  status,
  onDelete,
}: {
  name: string;
  detail: string;
  pending: boolean;
  status: ReturnType<typeof useAdminAction>["status"];
  onDelete: () => void;
}) {
  return (
    <section className="space-y-2 rounded-xl border border-destructive/30 bg-white p-4">
      <h2 className="font-semibold text-destructive">Delete</h2>
      <p className="text-sm text-muted-foreground">{detail}</p>
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (window.confirm(`Delete "${name}" permanently? This can't be undone.`)) onDelete();
        }}
        className="rounded-lg border border-destructive/40 bg-white px-4 py-2 text-sm font-semibold text-destructive hover:bg-destructive/10 disabled:opacity-50"
      >
        Delete permanently
      </button>
      <StatusLine status={status} />
    </section>
  );
}
