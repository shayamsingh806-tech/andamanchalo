"use client";

import type { JSONContent } from "@tiptap/react";
import { RichEditor } from "@/components/editor/rich-editor";
import type { RichDoc } from "@/lib/content/rich-text";
import { isAllowedStoryHref } from "@/lib/stories/schema";

/*
 * The story body editor: the shared rich text editor limited to what stories
 * may contain (bold, italic, two heading levels, lists, quotes, rules and
 * links). Links carry ugc/nofollow while editing, as they do on the site.
 */
export function StoryEditor(props: {
  initial: RichDoc | null;
  onChange: (doc: JSONContent) => void;
  labelId: string;
  describedBy?: string;
  invalid?: boolean;
}) {
  return (
    <RichEditor
      {...props}
      headings={[2, 3]}
      code={false}
      isAllowedHref={isAllowedStoryHref}
      linkRel="noopener noreferrer nofollow ugc"
    />
  );
}
