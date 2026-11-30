import { History, MessageSquareText } from "lucide-react";

import {
  APPLICATION_STATUS_ICON,
  StatusTile,
} from "@/features/applications/components/status-visuals";
import { APPLICATION_STATUS_PRESENTATION } from "@/features/applications/domain/status-labels";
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

/** Herkese açık süreç geçmişi: yalnızca statü + tarih (gerekçe ve aktör gösterilmez). */
export function CustomerTimeline({
  timeline,
}: {
  readonly timeline: CustomerPortalView["timeline"];
}) {
  if (timeline.length === 0) return null;
  return (
    <section
      aria-labelledby="timeline-title"
      className="grid gap-3 rounded-3xl border bg-card p-5 shadow-sm sm:p-6"
      data-testid="portal-timeline"
    >
      <h2 id="timeline-title" className="flex items-center gap-2 text-lg leading-7 font-semibold">
        <History aria-hidden="true" className="size-5 text-primary" />
        Süreç geçmişi
      </h2>
      <ol className="grid">
        {timeline.map((entry, index) => {
          const presentation = APPLICATION_STATUS_PRESENTATION[entry.status];
          const last = index === timeline.length - 1;
          return (
            <li key={`${entry.at}-${index}`} className="relative flex gap-3 pb-4 last:pb-0">
              {last ? null : (
                <span
                  aria-hidden="true"
                  className="absolute top-9 bottom-0.5 left-[1.0625rem] w-px bg-border-strong"
                />
              )}
              <StatusTile icon={APPLICATION_STATUS_ICON[entry.status]} tone={presentation.tone} />
              <div className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 pt-1.5 text-base">
                <span className="font-medium">{presentation.label}</span>
                <time dateTime={entry.at} className="text-sm text-subtle-foreground tabular-nums">
                  {formatDateTime(entry.at)}
                </time>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
