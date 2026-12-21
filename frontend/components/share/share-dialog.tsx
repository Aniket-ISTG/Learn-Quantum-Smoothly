"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { ApiError, errorMessage } from "@/lib/api/client";
import { useResource } from "@/lib/api/use-resource";
import type { Framework, QuirkCircuit, ShareSummary } from "@/lib/api/types";
import { useSession } from "@/lib/auth/use-session";
import { Button, ButtonLink } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { ErrorState, LoadingBlock } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";

type Payload =
  | { kind: "circuit"; circuit: QuirkCircuit }
  | { kind: "code"; framework: Framework; code: string };

const TITLE_MAX = 120;
const LIMIT_MESSAGE = "You have 500 links. Revoke one to make another";

function formatDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString();
}

function shareUrl(share: ShareSummary): string {
  return `${window.location.origin}${share.path}`;
}

export function ShareDialog({
  open,
  onClose,
  payload,
  defaultTitle,
}: {
  open: boolean;
  onClose(): void;
  payload: Payload;
  defaultTitle?: string;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Share"
      description="Anyone with the link can read a snapshot, fork it and export it. Later edits do not change the link."
    >
      <ShareBody payload={payload} defaultTitle={defaultTitle} />
    </Dialog>
  );
}

function ShareBody({ payload, defaultTitle }: { payload: Payload; defaultTitle?: string }) {
  const { toast } = useToast();
  const session = useSession();
  const signedIn = session.status === "signed-in";
  const [title, setTitle] = useState((defaultTitle ?? "").slice(0, TITLE_MAX));
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [created, setCreated] = useState<ShareSummary | null>(null);
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [revoking, setRevoking] = useState<ShareSummary | null>(null);
  const [revokeBusy, setRevokeBusy] = useState(false);

  const shares = useResource<ShareSummary[]>(
    signedIn ? "shares" : null,
    async () =>
      [...(await api.shares.list()).shares].sort(
        (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
      ),
  );

  useEffect(
    () => () => {
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
    },
    [],
  );

  async function copy(share: ShareSummary) {
    try {
      await navigator.clipboard.writeText(shareUrl(share));
    } catch {
      toast({ title: "Could not copy", description: "Select the link and copy it by hand.", tone: "error" });
      return;
    }
    setCopied(true);
    if (copiedTimer.current) clearTimeout(copiedTimer.current);
    copiedTimer.current = setTimeout(() => setCopied(false), 2000);
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setCreateError(null);
    const trimmed = title.trim();
    const base = trimmed ? { title: trimmed } : {};
    try {
      const { share } =
        payload.kind === "circuit"
          ? await api.shares.create({ kind: "circuit", ...base, circuit: payload.circuit })
          : await api.shares.create({
              kind: "code",
              ...base,
              framework: payload.framework,
              code: payload.code,
            });
      setCreated(share);
      setCopied(false);
      shares.reload();
    } catch (err) {
      setCreateError(err instanceof ApiError && err.status === 409 ? LIMIT_MESSAGE : errorMessage(err));
    } finally {
      setCreating(false);
    }
  }

  async function confirmRevoke() {
    if (!revoking) return;
    setRevokeBusy(true);
    try {
      const { revoked } = await api.shares.revoke(revoking.token);
      if (revoked) {
        toast({ title: "Link revoked", tone: "success" });
        if (created?.token === revoking.token) setCreated(null);
        shares.reload();
      } else {
        toast({ title: "Link was not revoked", description: "It may already be gone. Reload the list.", tone: "error" });
        shares.reload();
      }
      setRevoking(null);
    } catch (err) {
      toast({ title: "Could not revoke the link", description: errorMessage(err), tone: "error" });
    } finally {
      setRevokeBusy(false);
    }
  }

  if (session.status === "loading") return <LoadingBlock label="Checking sign-in" lines={2} />;

  if (!signedIn) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-body text-ink-2">Sign in to create a share link.</p>
        <ButtonLink
          href={`/login?next=${encodeURIComponent(window.location.pathname)}`}
          variant="primary"
          size="sm"
        >
          Sign in
        </ButtonLink>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={create} className="flex flex-col gap-3" noValidate>
        <Field
          label="Title"
          htmlFor="share-title"
          hint={`${title.length}/${TITLE_MAX}. Optional.`}
          error={createError ?? undefined}
        >
          <Input
            id="share-title"
            value={title}
            maxLength={TITLE_MAX}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Untitled"
          />
        </Field>
        <div>
          <Button type="submit" variant="primary" size="sm" icon="link" loading={creating}>
            Create link
          </Button>
        </div>
      </form>

      {created && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="share-link" className="text-small font-medium text-ink">
            Link
          </label>
          <div className="flex items-center gap-2">
            <Input
              id="share-link"
              readOnly
              value={shareUrl(created)}
              onFocus={(e) => e.currentTarget.select()}
              className="font-mono text-small"
            />
            <Button size="sm" onClick={() => void copy(created)} aria-live="polite">
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
        </div>
      )}

      <section aria-labelledby="share-links-heading" className="flex flex-col gap-2">
        <h3 id="share-links-heading" className="text-body font-medium text-ink">
          Your links
        </h3>
        {(shares.status === "idle" || shares.status === "loading") && (
          <LoadingBlock label="Loading your links" lines={2} />
        )}
        {shares.status === "error" && (
          <ErrorState
            title="Could not load your links"
            message={errorMessage(shares.error)}
            onRetry={shares.reload}
          />
        )}
        {shares.status === "empty" && (
          <p className="text-small text-ink-2">No links yet.</p>
        )}
        {shares.status === "success" && shares.data && (
          <ul className="flex flex-col divide-y divide-line rounded-lg border border-line">
            {shares.data.map((s) => (
              <li key={s.token} className="flex items-center gap-3 px-3 py-2">
                <Icon name={s.kind === "circuit" ? "map" : "file"} className="shrink-0 text-ink-3" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-body text-ink">{s.title ?? "Untitled"}</p>
                  <p className="text-meta text-ink-3">
                    {s.kind === "circuit" ? "Circuit" : "Code"} · {formatDate(s.createdAt)}
                  </p>
                </div>
                <Button variant="danger" size="sm" onClick={() => setRevoking(s)}>
                  Revoke
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Dialog
        open={revoking !== null}
        onClose={() => (revokeBusy ? undefined : setRevoking(null))}
        size="sm"
        title="Revoke this link?"
        description="Anyone who has it will see a not-found page. Forks they already made stay."
        footer={
          <>
            <Button size="sm" onClick={() => setRevoking(null)} disabled={revokeBusy}>
              Cancel
            </Button>
            <Button variant="danger" size="sm" loading={revokeBusy} onClick={() => void confirmRevoke()}>
              Revoke
            </Button>
          </>
        }
      >
        <p className="text-small text-ink-2">{revoking?.title ?? "Untitled"}</p>
      </Dialog>
    </div>
  );
}
