import { SearchIcon } from "lucide-react";
import { routes } from "@/lib/routes";
import { cn } from "@/lib/utils";

/** Plain GET form so search works before (and without) JavaScript. */
export function HeaderSearch({ className, id = "site-search" }: { className?: string; id?: string }) {
  return (
    <form action={routes.search} method="get" role="search" className={cn("relative", className)}>
      <label htmlFor={id} className="sr-only">
        Search destinations, activities and guides
      </label>
      <SearchIcon
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <input
        id={id}
        name="q"
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        maxLength={200}
        placeholder="Search beaches, scuba, ferries…"
        className="h-10 w-full rounded-full border border-input bg-white pr-4 pl-9 text-sm text-ink placeholder:text-muted-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/30"
      />
    </form>
  );
}
