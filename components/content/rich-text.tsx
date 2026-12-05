import Link from "next/link";
import type { ReactNode } from "react";
import { anchorId, type RichDoc, type RichMark, type RichNode } from "@/lib/content/rich-text";
import { cn } from "@/lib/utils";
import { TodoText } from "./todo-text";

/**
 * Server-side renderer for stored Tiptap/ProseMirror JSON. Only the node and
 * mark types validated by lib/content/rich-text.ts exist here, so unknown
 * content can never inject markup. No client JavaScript is shipped.
 */
export function RichText({ doc, className, ugc = false }: { doc: RichDoc | null; className?: string; ugc?: boolean }) {
  if (!doc || doc.content.length === 0) return null;
  return <div className={cn("prose-content", className)}>{renderNodes(doc.content, ugc)}</div>;
}

/**
 * `ugc`: written by a traveller, not by us. Links are marked rel="ugc" and
 * text is shown as written (no TODO-VERIFY placeholder handling).
 */
function renderNodes(nodes: readonly RichNode[] | undefined, ugc: boolean): ReactNode {
  return nodes?.map((node, i) => <RenderNode key={i} node={node} ugc={ugc} />);
}

function plainText(nodes: readonly RichNode[] | undefined): string {
  return (nodes ?? []).map((n) => (n.type === "text" ? n.text : "")).join("");
}

function RenderNode({ node, ugc }: { node: RichNode; ugc: boolean }): ReactNode {
  switch (node.type) {
    case "text":
      return applyMarks(ugc ? node.text : <TodoText value={node.text} />, node.marks, ugc);
    case "hardBreak":
      return <br />;
    case "horizontalRule":
      return <hr />;
    case "paragraph":
      return <p>{renderNodes(node.content, ugc)}</p>;
    case "heading": {
      const Tag = `h${node.attrs.level}` as "h2" | "h3" | "h4";
      // H2s get stable anchors (table of contents, deep links from llms.txt).
      const id = node.attrs.level === 2 ? anchorId(plainText(node.content)) : undefined;
      return <Tag id={id}>{renderNodes(node.content, ugc)}</Tag>;
    }
    case "bulletList":
      return <ul>{renderNodes(node.content, ugc)}</ul>;
    case "orderedList":
      return <ol>{renderNodes(node.content, ugc)}</ol>;
    case "listItem":
      return <li>{renderNodes(node.content, ugc)}</li>;
    case "blockquote":
      return <blockquote>{renderNodes(node.content, ugc)}</blockquote>;
  }
}

function applyMarks(children: ReactNode, marks: readonly RichMark[] | undefined, ugc: boolean): ReactNode {
  let out = children;
  for (const mark of marks ?? []) {
    switch (mark.type) {
      case "bold":
        out = <strong>{out}</strong>;
        break;
      case "italic":
        out = <em>{out}</em>;
        break;
      case "code":
        out = <code>{out}</code>;
        break;
      case "link":
        out = mark.attrs.href.startsWith("/") ? (
          <Link href={mark.attrs.href} rel={ugc ? "ugc" : undefined}>
            {out}
          </Link>
        ) : (
          // External links: no referrer leakage, no opener access.
          <a href={mark.attrs.href} rel={ugc ? "noopener noreferrer nofollow ugc" : "noopener noreferrer nofollow"} target="_blank">
            {out}
          </a>
        );
        break;
    }
  }
  return out;
}
