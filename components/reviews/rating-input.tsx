"use client";

import { useId, useState } from "react";
import { Star } from "lucide-react";
import { cn } from "@/lib/utils";

const WORDS = ["", "Terrible", "Poor", "Average", "Very good", "Excellent"];

/**
 * Star rating as a radio group: arrow keys move between stars, and screen
 * readers hear "4 stars, Very good". Optional ratings can be cleared.
 */
export function RatingInput({
  legend,
  value,
  onChange,
  size = "lg",
  optional = false,
  invalid = false,
}: {
  legend: string;
  value: number | null;
  onChange: (value: number | null) => void;
  size?: "lg" | "sm";
  optional?: boolean;
  invalid?: boolean;
}) {
  const name = useId();
  const [hover, setHover] = useState<number | null>(null);
  const shown = hover ?? value ?? 0;
  const icon = size === "lg" ? "size-8" : "size-5";

  return (
    <fieldset aria-invalid={invalid || undefined}>
      <legend className={cn("font-medium", size === "lg" ? "text-base" : "text-sm")}>
        {legend}
        {optional ? <span className="font-normal text-muted-foreground"> (optional)</span> : null}
      </legend>
      <div className="mt-1 flex items-center gap-3">
        <div className="flex" onMouseLeave={() => setHover(null)}>
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="cursor-pointer p-0.5" onMouseEnter={() => setHover(n)}>
              <input
                type="radio"
                name={name}
                value={n}
                checked={value === n}
                onChange={() => onChange(n)}
                className="peer sr-only"
              />
              <Star
                aria-hidden
                className={cn(
                  icon,
                  "rounded-sm transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-lagoon",
                  n <= shown ? "fill-coral text-coral" : "text-border",
                )}
              />
              <span className="sr-only">
                {n} {n === 1 ? "star" : "stars"}, {WORDS[n]}
              </span>
            </label>
          ))}
        </div>
        <span className="min-w-20 text-sm text-muted-foreground" aria-hidden>
          {WORDS[shown]}
        </span>
        {optional && value != null ? (
          <button type="button" onClick={() => onChange(null)} className="text-xs text-muted-foreground underline">
            Clear
          </button>
        ) : null}
      </div>
    </fieldset>
  );
}
