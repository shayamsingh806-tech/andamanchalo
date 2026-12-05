"use client";

import { Copy, Link2, Link2Off, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { deleteTrip, duplicateTrip, renameTrip, setTripShared } from "@/lib/itinerary/actions";
import { routes } from "@/lib/routes";

export interface TripListItem {
  id: string;
  title: string;
  days: number | null;
  updated: string;
  shareId: string | null;
}

async function copyLink(shareId: string) {
  const url = `${window.location.origin}${routes.sharedTrip(shareId)}`;
  try {
    await navigator.clipboard.writeText(url);
    toast.success("Link copied. Anyone with the link can view this trip.");
  } catch {
    toast.message(url);
  }
}

function TripRow({ trip }: { trip: TripListItem }) {
  const [renaming, setRenaming] = useState(false);
  const [shareId, setShareId] = useState(trip.shareId);
  const [pending, startTransition] = useTransition();

  const run = (fn: () => Promise<{ ok: boolean; message?: string }>, success?: string) =>
    startTransition(async () => {
      const res = await fn();
      if (!res.ok) toast.error(res.message ?? "Something went wrong. Please try again.");
      else if (success) toast.success(success);
    });

  return (
    <li className="flex flex-wrap items-center gap-3 rounded-xl border bg-white p-4" aria-busy={pending}>
      <div className="min-w-0 flex-1">
        {renaming ? (
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const title = new FormData(e.currentTarget).get("title");
              setRenaming(false);
              if (typeof title === "string" && title.trim() && title.trim() !== trip.title) run(() => renameTrip(trip.id, title));
            }}
          >
            <label htmlFor={`rename-${trip.id}`} className="sr-only">
              Trip name
            </label>
            <input id={`rename-${trip.id}`} name="title" defaultValue={trip.title} maxLength={120} autoFocus className="h-9 flex-1 rounded-lg border px-2.5" />
            <Button type="submit" size="sm">
              Save
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setRenaming(false)}>
              Cancel
            </Button>
          </form>
        ) : (
          <Link href={`${routes.itineraryBuilder}?trip=${trip.id}`} className="text-lg font-semibold hover:underline">
            {trip.title}
          </Link>
        )}
        <p className="text-sm text-muted-foreground">
          {trip.days ? `${trip.days} day${trip.days === 1 ? "" : "s"} · ` : ""}Updated {trip.updated}
          {shareId ? " · Shared" : ""}
        </p>
      </div>
      <div className="flex items-center gap-2">
        <Button asChild variant="outline" size="sm">
          <Link href={`${routes.itineraryBuilder}?trip=${trip.id}`}>Open</Link>
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="ghost" size="icon-sm" aria-label={`More options for ${trip.title}`} disabled={pending}>
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuItem onSelect={() => setRenaming(true)}>
              <Pencil /> Rename
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => run(() => duplicateTrip(trip.id), "Trip duplicated.")}>
              <Copy /> Duplicate
            </DropdownMenuItem>
            {shareId ? (
              <>
                <DropdownMenuItem onSelect={() => void copyLink(shareId)}>
                  <Link2 /> Copy share link
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() =>
                    run(async () => {
                      const res = await setTripShared(trip.id, false);
                      if (res.ok) setShareId(null);
                      return res;
                    }, "Sharing turned off. The old link no longer works.")
                  }
                >
                  <Link2Off /> Stop sharing
                </DropdownMenuItem>
              </>
            ) : (
              <DropdownMenuItem
                onSelect={() =>
                  run(async () => {
                    const res = await setTripShared(trip.id, true);
                    if (res.ok && res.shareId) {
                      setShareId(res.shareId);
                      await copyLink(res.shareId);
                    }
                    return res;
                  })
                }
              >
                <Link2 /> Create a share link
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              onSelect={() => {
                if (window.confirm(`Delete "${trip.title}"? This can't be undone.`)) run(() => deleteTrip(trip.id), "Trip deleted.");
              }}
            >
              <Trash2 /> Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  );
}

export function MyTripsList({ trips }: { trips: TripListItem[] }) {
  return (
    <ul className="space-y-3">
      {trips.map((t) => (
        <TripRow key={t.id} trip={t} />
      ))}
    </ul>
  );
}
