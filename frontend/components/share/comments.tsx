"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/api/client";
import type { Resource } from "@/lib/api/use-resource";
import type { Comment } from "@/lib/api/types";
import { Button, ButtonLink } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Select, Textarea } from "@/components/ui/field";
import { ErrorState, LoadingBlock } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";

const BODY_MAX = 2000;

export interface CircuitBounds {
  columns: number;
  qubits: number;
}

/** Numbers anchored comments 1, 2, 3 in list order; one marker per cell (the first comment on it). */
export function anchorMarkers(comments: Comment[]): {
  numbers: Map<string, number>;
  markers: { col: number; wire: number; label: string }[];
} {
  const numbers = new Map<string, number>();
  const markers: { col: number; wire: number; label: string }[] = [];
  const seen = new Set<string>();
  for (const c of comments) {
    if (!c.anchor) continue;
    const n = numbers.size + 1;
    numbers.set(c.id, n);
    const cell = `${c.anchor.col}:${c.anchor.wire}`;
    if (seen.has(cell)) continue;
    seen.add(cell);
    markers.push({ col: c.anchor.col, wire: c.anchor.wire, label: String(n) });
  }
  return { numbers, markers };
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString();
}

function anchorText(a: { col: number; wire: number }): string {
  return `column ${a.col + 1}, q${a.wire}`;
}

export function Comments({
  token,
  signedIn,
  bounds,
  comments,
}: {
  token: string;
  signedIn: boolean;
  /** null for code shares: no anchor selects */
  bounds: CircuitBounds | null;
  comments: Resource<Comment[]>;
}) {
  const { toast } = useToast();
  const [body, setBody] = useState("");
  const [col, setCol] = useState("");
  const [wire, setWire] = useState("");
  const [posting, setPosting] = useState(false);
  const [postError, setPostError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Comment | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const list = comments.data ?? [];
  const { numbers } = anchorMarkers(list);
  const trimmed = body.trim();
  const anchored = col !== "" && wire !== "";
  const halfAnchor = (col === "") !== (wire === "");

  async function post(e: React.FormEvent) {
    e.preventDefault();
    if (trimmed.length < 1 || trimmed.length > BODY_MAX || halfAnchor) return;
    setPosting(true);
    setPostError(null);
    try {
      await api.shares.addComment(token, {
        body: trimmed,
        anchor: anchored ? { col: Number(col), wire: Number(wire) } : null,
      });
      setBody("");
      setCol("");
      setWire("");
      comments.reload();
    } catch (err) {
      setPostError(errorMessage(err));
    } finally {
      setPosting(false);
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      const { deleted } = await api.comments.remove(deleting.id);
      if (deleted) {
        toast({ title: "Comment deleted", tone: "success" });
      } else {
        toast({ title: "Comment was not deleted", description: "It may already be gone.", tone: "error" });
      }
      comments.reload();
      setDeleting(null);
    } catch (err) {
      toast({ title: "Could not delete the comment", description: errorMessage(err), tone: "error" });
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <section aria-labelledby="comments-heading" className="flex flex-col gap-4">
      <h2 id="comments-heading" className="text-section font-medium text-ink">
        Comments
      </h2>

      {!signedIn && (
        <div className="flex flex-col items-start gap-3 rounded-lg border border-line bg-card p-4">
          <p className="text-body text-ink-2">Sign in to read and write comments.</p>
          <ButtonLink
            href={`/login?next=${encodeURIComponent(`/s/${token}`)}`}
            variant="primary"
            size="sm"
          >
            Sign in
          </ButtonLink>
        </div>
      )}

      {signedIn && (comments.status === "idle" || comments.status === "loading") && (
        <LoadingBlock label="Loading comments" lines={3} />
      )}
      {signedIn && comments.status === "error" && (
        <ErrorState
          title="Could not load comments"
          message={errorMessage(comments.error)}
          onRetry={comments.reload}
        />
      )}
      {signedIn && comments.status === "success" && list.length === 0 && (
        <p className="text-small text-ink-2">No comments yet.</p>
      )}
      {signedIn && comments.status === "success" && list.length > 0 && (
        <ul className="flex flex-col divide-y divide-line rounded-lg border border-line bg-card">
          {list.map((c) => {
            const n = numbers.get(c.id);
            return (
              <li key={c.id} className="flex items-start gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-small text-ink-2">
                    <span className="font-medium text-ink">{c.author.displayName ?? "Unnamed"}</span>
                    <span className="text-ink-3"> · {formatDate(c.createdAt)}</span>
                    {c.anchor && (
                      <span className="font-mono tabular-nums text-ink-3">
                        {" "}
                        · {n !== undefined ? `${n} · ` : ""}
                        {anchorText(c.anchor)}
                      </span>
                    )}
                  </p>
                  <p className="mt-1 whitespace-pre-wrap break-words text-body text-ink">{c.body}</p>
                </div>
                {c.canDelete && (
                  <Button variant="danger" size="sm" onClick={() => setDeleting(c)}>
                    Delete
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {signedIn && (
        <form onSubmit={post} className="flex flex-col gap-3" noValidate>
          <Field
            label="Add a comment"
            htmlFor="comment-body"
            hint={`${body.length}/${BODY_MAX}`}
            error={postError ?? undefined}
          >
            <Textarea
              id="comment-body"
              rows={3}
              value={body}
              maxLength={BODY_MAX}
              onChange={(e) => setBody(e.target.value)}
            />
          </Field>
          {bounds && (
            <div className="grid max-w-md grid-cols-2 gap-3">
              <Field
                label="Column"
                htmlFor="comment-col"
                error={halfAnchor && col === "" ? "Pick a column or clear the wire" : undefined}
              >
                <Select id="comment-col" value={col} onChange={(e) => setCol(e.target.value)}>
                  <option value="">None</option>
                  {Array.from({ length: bounds.columns }, (_, i) => (
                    <option key={i} value={i}>
                      {i + 1}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field
                label="Wire"
                htmlFor="comment-wire"
                error={halfAnchor && wire === "" ? "Pick a wire or clear the column" : undefined}
              >
                <Select id="comment-wire" value={wire} onChange={(e) => setWire(e.target.value)}>
                  <option value="">None</option>
                  {Array.from({ length: bounds.qubits }, (_, i) => (
                    <option key={i} value={i}>
                      q{i}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          )}
          <div>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              icon="comment"
              loading={posting}
              disabled={trimmed.length < 1 || halfAnchor}
            >
              Post comment
            </Button>
          </div>
        </form>
      )}

      <Dialog
        open={deleting !== null}
        onClose={() => (deleteBusy ? undefined : setDeleting(null))}
        size="sm"
        title="Delete this comment?"
        description="This cannot be undone."
        footer={
          <>
            <Button size="sm" onClick={() => setDeleting(null)} disabled={deleteBusy}>
              Cancel
            </Button>
            <Button variant="danger" size="sm" loading={deleteBusy} onClick={() => void confirmDelete()}>
              Delete
            </Button>
          </>
        }
      >
        <p className="whitespace-pre-wrap break-words text-small text-ink-2">{deleting?.body}</p>
      </Dialog>
    </section>
  );
}
