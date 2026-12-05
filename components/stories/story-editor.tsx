"use client";

import { EditorContent, useEditor, useEditorState, type JSONContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Bold, Heading2, Heading3, Italic, Link2, List, ListOrdered, Minus, Quote, Redo2, Undo2 } from "lucide-react";
import type { ReactNode } from "react";
import type { RichDoc } from "@/lib/content/rich-text";
import { isAllowedStoryHref } from "@/lib/stories/schema";
import { cn } from "@/lib/utils";

/*
 * The story body editor (Tiptap). Only what the site renders is enabled:
 * bold, italic, two heading levels, lists, quotes, rules and links (https
 * or this site's paths). The server cleans and validates the JSON again.
 */

/** "example.com/x" -> "https://example.com/x"; site paths stay as they are. */
function normaliseHref(raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  const href = v.startsWith("/") || /^https:\/\//i.test(v) ? v : /^[a-z][a-z0-9+.-]*:/i.test(v) ? v : `https://${v}`;
  return isAllowedStoryHref(href) ? href : null;
}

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

export function StoryEditor({
  initial,
  onChange,
  labelId,
  describedBy,
  invalid,
}: {
  initial: RichDoc | null;
  onChange: (doc: JSONContent) => void;
  labelId: string;
  describedBy?: string;
  invalid?: boolean;
}) {
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        code: false,
        codeBlock: false,
        strike: false,
        underline: false,
        link: {
          openOnClick: false,
          autolink: false,
          linkOnPaste: true,
          defaultProtocol: "https",
          isAllowedUri: (url) => isAllowedStoryHref(url),
          HTMLAttributes: { rel: "noopener noreferrer nofollow ugc", target: null },
        },
      }),
    ],
    content: (initial as JSONContent | null) ?? undefined,
    editorProps: {
      attributes: {
        class: "prose-content min-h-80 max-w-none px-4 py-3 focus:outline-none",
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
            h2: e.isActive("heading", { level: 2 }),
            h3: e.isActive("heading", { level: 3 }),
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
    const href = normaliseHref(raw);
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
        <span className="mx-1 w-px bg-border" aria-hidden />
        <ToolButton label="Heading" active={state?.h2} onClick={() => chain()?.toggleHeading({ level: 2 }).run()}>
          <Heading2 className="size-4" aria-hidden />
        </ToolButton>
        <ToolButton label="Subheading" active={state?.h3} onClick={() => chain()?.toggleHeading({ level: 3 }).run()}>
          <Heading3 className="size-4" aria-hidden />
        </ToolButton>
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
      {editor ? <EditorContent editor={editor} /> : <div className="min-h-80 px-4 py-3 text-muted-foreground">Loading editor…</div>}
    </div>
  );
}
