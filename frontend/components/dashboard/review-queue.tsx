"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/api/client";
import { useResource } from "@/lib/api/use-resource";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import { ErrorState, LoadingBlock } from "@/components/ui/states";
import { lessonHref, moduleById } from "@/content/curriculum";

export function ReviewQueue() {
  const router = useRouter();
  const reviews = useResource("reviews-list", () => api.reviews.list());
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [startError, setStartError] = useState<string | null>(null);

  async function reviewNow() {
    setBusy(true);
    setNotice(null);
    setStartError(null);
    try {
      const { set } = await api.practice.create({ source: "review" });
      if (set === null) {
        setNotice("Nothing due right now");
        reviews.reload();
        return;
      }
      router.push(`/practice/${set.id}`);
    } catch (err) {
      setStartError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  let body;
  if (reviews.status === "idle" || reviews.status === "loading") {
    body = (
      <div className="p-4">
        <LoadingBlock label="Loading your review queue" lines={3} />
      </div>
    );
  } else if (reviews.status === "error" || !reviews.data) {
    body = (
      <div className="p-4">
        <ErrorState
          title="Could not load your review queue"
          message={errorMessage(reviews.error)}
          code={reviews.error?.code}
          onRetry={reviews.reload}
        />
      </div>
    );
  } else {
    const { due, counts } = reviews.data;
    body = (
      <div className="flex flex-col">
        {due.length === 0 ? (
          <p className="px-4 py-4 text-small text-ink-2">Nothing due right now</p>
        ) : (
          <ul className="divide-y divide-line">
            {due.map((r) => (
              <li key={r.conceptId} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-body font-medium text-ink">{r.title}</p>
                  <p className="text-meta text-ink-2">{moduleById(r.moduleId)?.title ?? r.moduleId}</p>
                </div>
                <span className="font-mono tabular-nums text-meta text-ink-3">box {r.box} of 3</span>
                <span className="font-mono tabular-nums text-meta text-ink-3">
                  {r.lapses} {r.lapses === 1 ? "lapse" : "lapses"}
                </span>
                <Link
                  href={lessonHref(r.lessonId)}
                  className="text-small text-accent-ink underline transition-colors duration-150 ease-out hover:text-ink"
                >
                  Open lesson
                </Link>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3">
          <p className="text-small text-ink-2">
            {counts.upcoming} {counts.upcoming === 1 ? "review" : "reviews"} coming up in the next 7 days
            {counts.due > due.length ? ` · ${counts.due} due in total` : ""}
          </p>
          {counts.due > 0 && (
            <Button variant="primary" loading={busy} onClick={reviewNow}>
              Review now
            </Button>
          )}
        </div>
        {notice && (
          <p role="status" className="px-4 pb-3 text-small text-ink-2">
            {notice}
          </p>
        )}
        {startError && (
          <p role="alert" className="px-4 pb-3 text-small text-negative">
            Could not start the review. {startError}
          </p>
        )}
      </div>
    );
  }

  return (
    <div id="reviews" className="scroll-mt-16">
      <Panel title="Review queue">{body}</Panel>
    </div>
  );
}
