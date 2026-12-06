"use client";

import {
  CalendarPlus,
  Check,
  ChevronDown,
  Copy,
  Download,
  FileText,
  Link2,
  Link2Off,
  MessageCircle,
  RotateCcw,
  Save,
  Send,
  Share2,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { PlannerCatalog } from "@/lib/itinerary/catalog";
import type { ScheduledTrip } from "@/lib/itinerary/engine";
import { buildIcs, googleCalendarUrl } from "@/lib/itinerary/ics";
import type { TripInputs, TripPlan } from "@/lib/itinerary/schema";
import { shareText } from "@/lib/itinerary/share";
import { routes } from "@/lib/routes";

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const fileBase = (title: string) =>
  title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "itinerary";

async function copy(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(done);
  } catch {
    toast.error("Couldn't copy. Your browser blocked the clipboard.");
  }
}

export function TripActions({
  plan,
  inputs,
  catalog,
  scheduled,
  tripId,
  shareId,
  dirty,
  saving,
  onSave,
  onShare,
  onQuote,
  onStartOver,
}: {
  plan: TripPlan;
  inputs: TripInputs;
  catalog: PlannerCatalog;
  scheduled: ScheduledTrip;
  tripId: string | null;
  shareId: string | null;
  dirty: boolean;
  saving: boolean;
  onSave: () => Promise<boolean>;
  /**
   * Turn the share link on or off. Resolves to the new share id (null once
   * sharing is off), or to null itself when it failed (the error is shown).
   */
  onShare: (shared: boolean) => Promise<{ shareId: string | null } | null>;
  onQuote: () => void;
  onStartOver: () => void;
}) {
  const [pdfBusy, setPdfBusy] = useState(false);
  const shareUrl = (id: string | null) => (id ? `${window.location.origin}${routes.sharedTrip(id)}` : null);
  const currentShareUrl = shareUrl(shareId);

  const ensureShareLink = async (): Promise<string | null> => {
    if (shareId && !dirty) return shareUrl(shareId);
    if (!tripId || dirty) {
      // Sharing shows the saved version, so save first.
      if (!(await onSave())) return null;
    }
    return shareUrl(shareId ?? (await onShare(true))?.shareId ?? null);
  };

  const downloadPdf = async () => {
    setPdfBusy(true);
    try {
      const res = await fetch("/api/itinerary/pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inputs, plan, url: currentShareUrl }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      download(await res.blob(), `${fileBase(plan.title)}.pdf`);
    } catch {
      toast.error("We couldn't make the PDF. Please try again.");
    } finally {
      setPdfBusy(false);
    }
  };

  const downloadIcs = () => {
    const ics = buildIcs(plan, inputs, catalog, {
      host: window.location.host,
      now: new Date(),
      url: currentShareUrl,
      scheduled,
    });
    if (ics) download(new Blob([ics], { type: "text/calendar;charset=utf-8" }), `${fileBase(plan.title)}.ics`);
  };

  const googleUrl = googleCalendarUrl(plan, inputs, catalog, currentShareUrl);
  const saveLabel = saving ? "Saving…" : tripId ? (dirty ? "Save changes" : "Saved") : "Save trip";

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" variant={tripId && !dirty ? "outline" : "default"} onClick={() => void onSave()} disabled={saving || (Boolean(tripId) && !dirty)}>
        {tripId && !dirty ? <Check /> : <Save />} {saveLabel}
      </Button>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="outline">
            <Share2 /> Share <ChevronDown className="size-3.5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-60">
          <DropdownMenuItem
            onSelect={async () => {
              const url = await ensureShareLink();
              if (url) await copy(url, "Link copied. Anyone with the link can view this trip.");
            }}
          >
            <Link2 /> {shareId ? "Copy share link" : "Create a share link"}
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={async () => {
              const url = await ensureShareLink();
              window.open(`https://wa.me/?text=${encodeURIComponent(shareText(plan, inputs, catalog, url))}`, "_blank", "noopener,noreferrer");
            }}
          >
            <MessageCircle /> Share on WhatsApp
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void copy(shareText(plan, inputs, catalog, currentShareUrl), "Trip copied as text.")}>
            <Copy /> Copy as text
          </DropdownMenuItem>
          {shareId ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={async () => {
                  if (await onShare(false)) toast.success("Sharing turned off. The old link no longer works.");
                }}
              >
                <Link2Off /> Stop sharing
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="outline">
            <Download /> Export <ChevronDown className="size-3.5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-64">
          <DropdownMenuItem disabled={pdfBusy} onSelect={() => void downloadPdf()}>
            <FileText /> {pdfBusy ? "Making the PDF…" : "Download PDF"}
          </DropdownMenuItem>
          {inputs.startDate ? (
            <>
              <DropdownMenuItem onSelect={downloadIcs}>
                <CalendarPlus /> Add to calendar (.ics)
              </DropdownMenuItem>
              {googleUrl ? (
                <DropdownMenuItem asChild>
                  <a href={googleUrl} target="_blank" rel="noopener noreferrer">
                    <CalendarPlus /> Add to Google Calendar
                  </a>
                </DropdownMenuItem>
              ) : null}
            </>
          ) : (
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
              Set a start date to add the trip to your calendar.
            </DropdownMenuLabel>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <Button type="button" onClick={onQuote} className="bg-coral text-ink hover:bg-coral/90">
        <Send /> Get this trip quoted
      </Button>

      <Button type="button" variant="ghost" onClick={onStartOver} className="ml-auto">
        <RotateCcw /> Start over
      </Button>
    </div>
  );
}
