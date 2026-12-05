"use client";

import { useId, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { JSONContent } from "@tiptap/react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { keptPhotos, photoPayload, PhotoUploader, type PhotoDraft } from "@/components/reviews/photo-uploader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Turnstile, turnstileSiteKey } from "@/components/ui/turnstile";
import { richDocSchema, richTextToPlain } from "@/lib/content/rich-text";
import { routes } from "@/lib/routes";
import { deleteStory, saveStory } from "@/lib/stories/actions";
import type { MyStory, MyTripOption } from "@/lib/stories/mine";
import { cleanStoryDoc, STORY_LIMITS } from "@/lib/stories/schema";
import { StoryEditor } from "./story-editor";

/*
 * Write or edit a traveller story (spec §9): title, summary, cover, body,
 * photos, places visited, trip dates and optionally one of your saved trips.
 * Saving sends the story to moderation; the server validates it all again.
 */

export interface PlaceOption {
  id: string;
  name: string;
  /** For attractions and activities: the island or town they're on. */
  where?: string;
}

function plainLength(doc: JSONContent | null): number {
  const parsed = richDocSchema.safeParse(cleanStoryDoc(doc));
  return parsed.success ? richTextToPlain(parsed.data).length : 0;
}

function todayIst(): string {
  return new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
}

export function StoryForm({
  userId,
  existing,
  destinations,
  pois,
  trips,
}: {
  userId: string;
  existing: MyStory | null;
  destinations: PlaceOption[];
  pois: PlaceOption[];
  trips: MyTripOption[];
}) {
  const router = useRouter();
  const bodyLabel = useId();
  const [title, setTitle] = useState(existing?.title ?? "");
  const [excerpt, setExcerpt] = useState(existing?.excerpt ?? "");
  const [body, setBody] = useState<JSONContent | null>((existing?.body as JSONContent | null) ?? null);
  const [cover, setCover] = useState<PhotoDraft[]>(() => keptPhotos(existing?.cover ? [existing.cover] : []));
  const [photos, setPhotos] = useState<PhotoDraft[]>(() => keptPhotos(existing?.photos ?? []));
  const [placeIds, setPlaceIds] = useState<string[]>(existing?.destinationIds ?? []);
  const [poiIds, setPoiIds] = useState<string[]>(existing?.poiIds ?? []);
  const [poiFilter, setPoiFilter] = useState("");
  const [tripStart, setTripStart] = useState(existing?.tripStart ?? "");
  const [tripEnd, setTripEnd] = useState(existing?.tripEnd ?? "");
  const [tripId, setTripId] = useState(existing?.tripId ?? "");
  const [uploadingCover, setUploadingCover] = useState(0);
  const [uploadingPhotos, setUploadingPhotos] = useState(0);
  const [token, setToken] = useState<string | null>(null);
  const [turnstileKey, setTurnstileKey] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<{ message: string; field?: string } | null>(null);
  const [done, setDone] = useState<{ id: string; photosSkipped: number } | null>(null);

  const length = useMemo(() => plainLength(body), [body]);
  const uploading = uploadingCover + uploadingPhotos;
  const shownPois = useMemo(() => {
    const q = poiFilter.trim().toLowerCase();
    const list = q ? pois.filter((p) => `${p.name} ${p.where ?? ""}`.toLowerCase().includes(q)) : pois;
    // Chosen ones stay visible whatever the filter.
    return [...pois.filter((p) => poiIds.includes(p.id) && !list.includes(p)), ...list];
  }, [pois, poiFilter, poiIds]);

  const toggle = (list: string[], set: (v: string[]) => void, id: string, max: number) => {
    if (list.includes(id)) set(list.filter((x) => x !== id));
    else if (list.length < max) set([...list, id]);
  };

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (length < STORY_LIMITS.bodyMinChars) {
      return setError({ message: `Write at least ${STORY_LIMITS.bodyMinChars} characters in your story.`, field: "body" });
    }
    setPending(true);
    const coverDraft = cover[0];
    const result = await saveStory({
      id: existing?.id,
      title,
      excerpt: excerpt || undefined,
      body: body ?? { type: "doc", content: [] },
      keepCoverId: coverDraft?.kind === "kept" ? coverDraft.id : null,
      newCover:
        coverDraft?.kind === "new"
          ? { path: coverDraft.path, caption: coverDraft.caption.trim() || undefined, width: coverDraft.width, height: coverDraft.height }
          : null,
      ...photoPayload(photos),
      destinationIds: placeIds,
      poiIds,
      tripStart: tripStart || null,
      tripEnd: tripEnd || null,
      tripId: tripId || null,
      turnstileToken: token,
    });
    setPending(false);
    if (result.ok) {
      setDone({ id: result.id, photosSkipped: result.photosSkipped });
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    setToken(null);
    setTurnstileKey((k) => k + 1);
    setError({ message: result.message, field: result.field });
  }

  async function onDelete() {
    if (!existing || !window.confirm("Delete your story and its photos? This can't be undone.")) return;
    setPending(true);
    const result = await deleteStory(existing.id);
    setPending(false);
    if (result.ok) router.push(routes.myStories);
    else setError({ message: result.message });
  }

  if (done) {
    return (
      <div className="rounded-2xl border bg-lagoon-50/50 p-6" role="status">
        <p className="flex items-start gap-2 text-lg font-semibold text-ink">
          <CheckCircle2 className="mt-1 size-5 shrink-0 text-success" aria-hidden />
          Thank you! Your story is with our moderators.
        </p>
        <p className="mt-2 text-muted-foreground">
          We read every story before it&apos;s published and we&apos;ll email you when it&apos;s live. You can keep editing
          it from My stories.
        </p>
        {done.photosSkipped > 0 ? (
          <p className="mt-2 text-sm text-destructive">
            {done.photosSkipped === 1 ? "One photo" : `${done.photosSkipped} photos`} couldn&apos;t be saved. Edit your story
            to add them again.
          </p>
        ) : null}
        <div className="mt-4 flex flex-wrap gap-3">
          <Button asChild>
            <Link href={routes.myStories}>My stories</Link>
          </Button>
          <Button asChild variant="outline">
            <a href={routes.writeStory(done.id)}>Keep editing</a>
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
          <p className="font-semibold">Our moderators couldn&apos;t publish this story</p>
          <p className="mt-1">{existing.rejectionReason}</p>
          <p className="mt-1 text-muted-foreground">Edit it below and send it again.</p>
        </div>
      ) : existing?.status === "approved" ? (
        <p className="rounded-lg bg-muted p-3 text-sm">
          Your story is published. Saving changes sends it back to our moderators, and it&apos;s hidden until they approve it
          again.
        </p>
      ) : null}

      <label className="block">
        <span className="font-medium">Title</span>
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={STORY_LIMITS.titleMax}
          placeholder="e.g. Five slow days on Havelock with our kids"
          aria-invalid={invalid("title")}
          className="mt-1 h-10"
        />
      </label>

      <label className="block">
        <span className="font-medium">
          Summary <span className="font-normal text-muted-foreground">(optional)</span>
        </span>
        <textarea
          value={excerpt}
          onChange={(e) => setExcerpt(e.target.value)}
          rows={2}
          maxLength={STORY_LIMITS.excerptMax}
          placeholder="One or two sentences shown on story cards"
          className="mt-1 w-full rounded-lg border px-3 py-2"
        />
      </label>

      <PhotoUploader
        userId={userId}
        photos={cover}
        setPhotos={setCover}
        max={1}
        label="Cover photo"
        onUploadingChange={setUploadingCover}
      />

      <div>
        <p id={bodyLabel} className="font-medium">
          Your story
        </p>
        <p className="mb-2 text-sm text-muted-foreground">
          Where you went, what surprised you, what you&apos;d do differently. Headings help readers find their way around.
        </p>
        <StoryEditor
          initial={existing?.body ?? null}
          onChange={setBody}
          labelId={bodyLabel}
          describedBy="story-body-count"
          invalid={!!invalid("body")}
        />
        <p id="story-body-count" className="mt-1 text-xs text-muted-foreground">
          {length < STORY_LIMITS.bodyMinChars
            ? `At least ${STORY_LIMITS.bodyMinChars - length} more characters.`
            : `${length.toLocaleString("en-IN")} characters`}
        </p>
      </div>

      <PhotoUploader
        userId={userId}
        photos={photos}
        setPhotos={setPhotos}
        max={STORY_LIMITS.photos}
        label="Photo gallery"
        onUploadingChange={setUploadingPhotos}
      />

      <fieldset>
        <legend className="font-medium">
          Places you visited <span className="font-normal text-muted-foreground">(up to {STORY_LIMITS.places})</span>
        </legend>
        <p className="text-sm text-muted-foreground">Your story will be linked from these places&apos; pages once it&apos;s published.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {destinations.map((d) => {
            const on = placeIds.includes(d.id);
            return (
              <label
                key={d.id}
                className={`cursor-pointer rounded-full border px-3 py-1.5 text-sm has-focus-visible:outline-2 has-focus-visible:outline-lagoon ${on ? "border-lagoon bg-lagoon-50 text-lagoon-700" : "hover:bg-muted"}`}
              >
                <input
                  type="checkbox"
                  className="sr-only"
                  checked={on}
                  onChange={() => toggle(placeIds, setPlaceIds, d.id, STORY_LIMITS.places)}
                />
                {d.name}
              </label>
            );
          })}
        </div>
      </fieldset>

      {pois.length ? (
        <fieldset>
          <legend className="font-medium">
            Attractions and activities{" "}
            <span className="font-normal text-muted-foreground">(optional, up to {STORY_LIMITS.pois})</span>
          </legend>
          <Input
            type="search"
            value={poiFilter}
            onChange={(e) => setPoiFilter(e.target.value)}
            placeholder="Filter, e.g. Radhanagar"
            aria-label="Filter attractions and activities"
            className="mt-2 h-9 max-w-sm"
          />
          <ul className="mt-2 max-h-60 space-y-1 overflow-y-auto rounded-lg border p-2">
            {shownPois.map((p) => (
              <li key={p.id}>
                <label className="flex cursor-pointer items-center gap-2 rounded px-1 py-0.5 text-sm hover:bg-muted">
                  <input
                    type="checkbox"
                    className="size-4 accent-lagoon"
                    checked={poiIds.includes(p.id)}
                    onChange={() => toggle(poiIds, setPoiIds, p.id, STORY_LIMITS.pois)}
                  />
                  {p.name}
                  {p.where ? <span className="text-muted-foreground">· {p.where}</span> : null}
                </label>
              </li>
            ))}
            {shownPois.length === 0 ? <li className="px-1 text-sm text-muted-foreground">Nothing matches.</li> : null}
          </ul>
        </fieldset>
      ) : null}

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-1 font-medium">
          Trip dates <span className="font-normal text-muted-foreground">(optional)</span>
        </legend>
        <label className="block text-sm">
          From
          <Input
            type="date"
            value={tripStart}
            max={todayIst()}
            onChange={(e) => setTripStart(e.target.value)}
            aria-invalid={invalid("tripStart")}
            className="mt-1 h-10"
          />
        </label>
        <label className="block text-sm">
          To
          <Input
            type="date"
            value={tripEnd}
            min={tripStart || undefined}
            onChange={(e) => setTripEnd(e.target.value)}
            aria-invalid={invalid("tripEnd")}
            className="mt-1 h-10"
          />
        </label>
      </fieldset>

      {trips.length ? (
        <label className="block">
          <span className="font-medium">
            Link one of your saved itineraries <span className="font-normal text-muted-foreground">(optional)</span>
          </span>
          <select value={tripId} onChange={(e) => setTripId(e.target.value)} className="mt-1 h-10 w-full rounded-lg border bg-white px-2">
            <option value="">No itinerary</option>
            {trips.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
                {t.shared ? "" : " (not shared)"}
              </option>
            ))}
          </select>
          <span className="mt-1 block text-xs text-muted-foreground">
            Readers see the itinerary only while it has a share link (My trips → Create a share link).
          </span>
        </label>
      ) : null}

      <div className="rounded-lg bg-muted/60 p-4 text-sm">
        <p className="font-semibold">Before you publish</p>
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-muted-foreground">
          <li>Tell your own story, with your own photos. Honest ups and downs help other travellers most.</li>
          <li>Leave out phone numbers, email addresses and other people&apos;s personal details.</li>
          <li>Our moderators read every story before it&apos;s published.</li>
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
          {uploading > 0 ? "Uploading photos…" : existing ? "Save changes" : "Send for review"}
        </Button>
        {existing ? (
          <Button type="button" variant="destructive" size="lg" className="h-11" onClick={onDelete} disabled={pending}>
            Delete story
          </Button>
        ) : null}
      </div>
    </form>
  );
}
