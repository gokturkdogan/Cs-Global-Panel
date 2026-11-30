import { MessageSquareText } from "lucide-react";

import { formatDateTime } from "@/lib/format";

import type { CustomerPortalView } from "../queries";

/** Müşteriye görünür yorumlar (salt okunur — BR-122; yazar bilgisi yok). Düz metin. */
export function CustomerComments({
  comments,
}: {
  readonly comments: CustomerPortalView["comments"];
}) {
  if (comments.length === 0) return null;
  return (
    <section
      aria-labelledby="comments-title"
      className="grid gap-3 rounded-3xl border bg-card p-5 shadow-sm sm:p-6"
      data-testid="portal-comments"
    >
      <h2 id="comments-title" className="flex items-center gap-2 text-lg leading-7 font-semibold">
        <MessageSquareText aria-hidden="true" className="size-5 text-primary" />
        CS Global&apos;den mesajlar
      </h2>
      <ol className="grid gap-3">
        {comments.map((comment, index) => (
          <li
            key={`${comment.createdAt}-${index}`}
            className="grid gap-1 rounded-2xl rounded-tl-sm bg-primary-light/60 px-4 py-3"
          >
            <p className="text-base wrap-anywhere whitespace-pre-line">{comment.body}</p>
            <p className="text-sm text-muted-foreground">
              {comment.documentTitle ? `${comment.documentTitle} · ` : ""}
              <time dateTime={comment.createdAt}>{formatDateTime(comment.createdAt)}</time>
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}
