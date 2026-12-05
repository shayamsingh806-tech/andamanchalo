"use client";

import { EditorContent, useEditor, useEditorState, type JSONContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Bold, Code, Heading2, Heading3, Heading4, Italic, Link2, List, ListOrdered, Minus, Quote, Redo2, Undo2 } from "lucide-react";
import type { ReactNode } from "react";
import { isAllowedRichHref, type RichDoc } from "@/lib/content/rich-text";
import { cn } from "@/lib/utils";

/*
 * Rich text editor (Tiptap) for story bodies and editorial pages. Only what
 * the site renders can be produced: bold, italic, optional inline code, the
 * configured heading levels, lists, quotes, rules and links (https or this
 * site's paths). The server cleans and validates the JSON again.
 */

/** "example.com/x" -> "https://example.com/x"; site paths stay as they are. */
function normaliseHref(raw: string, allowed: (href: string) => boolean): string | null {
  const v = raw.trim();
  if (!v) return null;
  const href = v.startsWith("/") || /^https:\/\//i.test(v) ? v : /^[a-z][a-z0-9+.-]*:/i.test(v) ? v : `https://${v}`;
  return allowed(href) ? href : null;
}

const HEADING_ICONS = { 2: Heading2, 3: Heading3, 4: Heading4 } as const;
const HEADING_LABELS = { 2: "Heading", 3: "Subheading", 4: "Minor heading" } as const;

function ToolButton({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn("rounded p-1.5 hover:bg-muted disabled:opacity-40", active && "bg-lagoon-50 text-lagoon-700")}
    >
      {children}
    </button>
  );
}

export interface RichEditorProps {
  initial: RichDoc | null;
  onChange: (doc: JSONContent) => void;
  labelId: string;
  describedBy?: string;
  invalid?: boolean;
  /** Heading levels offered in the toolbar. */
  headings?: ReadonlyArray<2 | 3 | 4>;
  /** Offer inline code. */
  code?: boolean;
  /** Which link addresses are accepted. */
  isAllowedHref?: (href: string) => boolean;
  /** rel on links while editing (the site's renderer decides the final rel). */
  linkRel?: string;
  minHeightClass?: string;
}

export function RichEditor({
  initial,
  onChange,
  labelId,
  describedBy,
  invalid,
  headings = [2, 3],
  code = false,
  isAllowedHref = isAllowedRichHref,
  linkRel = "noopener noreferrer",
  minHeightClass = "min-h-80",
}: RichEditorProps) {
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [...headings] },
        code: code ? {} : false,
        codeBlock: false,
        strike: false,
        underline: false,
        link: {
          openOnClick: false,
          autolink: false,
          linkOnPaste: true,
          defaultProtocol: "https",
          isAllowedUri: (url) => isAllowedHref(url),
          HTMLAttributes: { rel: linkRel, target: null },
        },
      }),
    ],
    content: (initial as JSONContent | null) ?? undefined,
    editorProps: {
      attributes: {
        class: cn("prose-content max-w-none px-4 py-3 focus:outline-none", minHeightClass),
        role: "textbox",
        "aria-multiline": "true",
        "aria-labelledby": labelId,
        ...(describedBy ? { "aria-describedby": describedBy } : {}),
        ...(invalid ? { "aria-invalid": "true" } : {}),
      },
    },
    onUpdate: ({ editor }) => onChange(editor.getJSON()),
  });

  const state = useEditorState({
    editor,
    selector: ({ editor: e }) =>
      e
        ? {
            bold: e.isActive("bold"),
            italic: e.isActive("italic"),
            code: e.isActive("code"),
            h2: e.isActive("heading", { level: 2 }),
            h3: e.isActive("heading", { level: 3 }),
            h4: e.isActive("heading", { level: 4 }),
            bullet: e.isActive("bulletList"),
            ordered: e.isActive("orderedList"),
            quote: e.isActive("blockquote"),
            link: e.isActive("link"),
            canUndo: e.can().undo(),
            canRedo: e.can().redo(),
          }
        : null,
  });

  function editLink() {
    if (!editor) return;
    const current = editor.getAttributes("link").href as string | undefined;
    const raw = window.prompt("Link address (https://… or a page on this site). Leave empty to remove the link.", current ?? "");
    if (raw === null) return;
    if (!raw.trim()) {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      return;
    }
    const href = normaliseHref(raw, isAllowedHref);
    if (!href) {
      window.alert("Please use an https:// address or a page on this site.");
      return;
    }
    editor.chain().focus().extendMarkRange("link").setLink({ href }).run();
  }

  const chain = () => editor?.chain().focus();

  return (
    <div className={cn("overflow-hidden rounded-lg border bg-white", invalid && "border-destructive")}>
      <div role="toolbar" aria-label="Formatting" className="flex flex-wrap gap-0.5 border-b bg-muted/40 p-1">
        <ToolButton label="Bold" active={state?.bold} onClick={() => chain()?.toggleBold().run()}>
          <Bold className="size-4" aria-hidden />
        </ToolButton>
        <ToolButton label="Italic" active={state?.italic} onClick={() => chain()?.toggleItalic().run()}>
          <Italic className="size-4" aria-hidden />
        </ToolButton>
        {code ? (
          <ToolButton label="Code" active={state?.code} onClick={() => chain()?.toggleCode().run()}>
            <Code className="size-4" aria-hidden />
          </ToolButton>
        ) : null}
        <span className="mx-1 w-px bg-border" aria-hidden />
        {headings.map((level) => {
          const Icon = HEADING_ICONS[level];
          return (
            <ToolButton
              key={level}
              label={HEADING_LABELS[level]}
              active={state?.[`h${level}`]}
              onClick={() => chain()?.toggleHeading({ level }).run()}
            >
              <Icon className="size-4" aria-hidden />
            </ToolButton>
          );
        })}
        <ToolButton label="Bulleted list" active={state?.bullet} onClick={() => chain()?.toggleBulletList().run()}>
          <List className="size-4" aria-hidden />
        </ToolButton>
        <ToolButton label="Numbered list" active={state?.ordered} onClick={() => chain()?.toggleOrderedList().run()}>
          <ListOrdered className="size-4" aria-hidden />
        </ToolButton>
        <ToolButton label="Quote" active={state?.quote} onClick={() => chain()?.toggleBlockquote().run()}>
          <Quote className="size-4" aria-hidden />
        </ToolButton>
        <ToolButton label="Divider" onClick={() => chain()?.setHorizontalRule().run()}>
          <Minus className="size-4" aria-hidden />
        </ToolButton>
        <ToolButton label="Link" active={state?.link} onClick={editLink}>
          <Link2 className="size-4" aria-hidden />
        </ToolButton>
        <span className="mx-1 w-px bg-border" aria-hidden />
        <ToolButton label="Undo" disabled={!state?.canUndo} onClick={() => chain()?.undo().run()}>
          <Undo2 className="size-4" aria-hidden />
        </ToolButton>
        <ToolButton label="Redo" disabled={!state?.canRedo} onClick={() => chain()?.redo().run()}>
          <Redo2 className="size-4" aria-hidden />
        </ToolButton>
      </div>
      {editor ? (
        <EditorContent editor={editor} />
      ) : (
        <div className={cn("px-4 py-3 text-muted-foreground", minHeightClass)}>Loading editor…</div>
      )}
    </div>
  );
}
