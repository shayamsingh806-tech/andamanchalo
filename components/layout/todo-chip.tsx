import { isTodo } from "@/lib/site";

/**
 * Renders a business detail, or nothing if it is still a TODO-VERIFY
 * placeholder. In development the placeholder is shown as a visible chip so
 * missing facts are obvious; production never shows it.
 */
export function VerifiedValue({ value, children }: { value: string; children?: React.ReactNode }) {
  if (!isTodo(value)) return <>{children ?? value}</>;
  if (process.env.NODE_ENV === "production") return null;
  return (
    <span
      className="inline-flex items-center rounded-sm border border-dashed border-warning bg-warning/10 px-1.5 py-0.5 font-mono text-[0.7rem] text-warning"
      title="Placeholder: listed in CONTENT_TODO.md"
    >
      {value}
    </span>
  );
}
