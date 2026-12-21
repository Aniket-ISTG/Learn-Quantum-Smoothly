"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { ApiError, errorMessage } from "@/lib/api/client";
import { useResource } from "@/lib/api/use-resource";
import type { Comment, SharedSnapshot } from "@/lib/api/types";
import { useSession } from "@/lib/auth/use-session";
import { fromQuirkJson } from "@/lib/circuit-builder/quirk-json";
import { labHref, setCodeHandoff } from "@/lib/handoff";
import { CircuitFigure } from "@/components/figure/circuit-figure";
import { ExportMenu } from "@/components/figure/export-menu";
import { Button, ButtonLink } from "@/components/ui/button";
import { CodeBlock } from "@/components/ui/code-block";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState, ErrorState, LoadingBlock } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { Comments, anchorMarkers, type CircuitBounds } from "./comments";

const NOT_FOUND = "This link was revoked or never existed";

function formatDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString();
}

export function SharedView({ token }: { token: string }) {
  const share = useResource<SharedSnapshot>(`share:${token}`, async () => (await api.shares.get(token)).share);
  const [revoked, setRevoked] = useState(false);

  if (revoked) {
    return (
      <EmptyState
        title={NOT_FOUND}
        action={
          <ButtonLink href="/lab" size="sm">
            Open the lab
          </ButtonLink>
        }
      />
    );
  }
  if (share.status === "idle" || share.status === "loading") {
    return <LoadingBlock label="Loading shared work" lines={4} />;
  }
  if (share.status === "error") {
    if (share.error instanceof ApiError && share.error.status === 404) {
      return (
        <EmptyState
          title={NOT_FOUND}
          action={
            <ButtonLink href="/lab" size="sm">
              Open the lab
            </ButtonLink>
          }
        />
      );
    }
    return <ErrorState title="Could not load this link" message={errorMessage(share.error)} onRetry={share.reload} />;
  }
  if (!share.data) return null;
  return <Loaded share={share.data} onRevoked={() => setRevoked(true)} />;
}

function Loaded({ share, onRevoked }: { share: SharedSnapshot; onRevoked(): void }) {
  const router = useRouter();
  const { toast } = useToast();
  const session = useSession();
  const signedIn = session.status === "signed-in";
  const [revoking, setRevoking] = useState(false);
  const [revokeBusy, setRevokeBusy] = useState(false);

  const comments = useResource<Comment[]>(signedIn ? `comments:${share.token}` : null, async () =>
    (await api.shares.comments(share.token)).comments,
  );

  const payload = share.payload;
  const circuit = "circuit" in payload ? payload.circuit : null;
  const code = "code" in payload ? payload : null;

  const bounds = useMemo<CircuitBounds | null>(() => {
    if (!circuit) return null;
    const r = fromQuirkJson(circuit);
    return r.ok ? { columns: r.circuit.columns.length, qubits: r.circuit.qubits } : null;
  }, [circuit]);

  const markers = useMemo(() => anchorMarkers(comments.data ?? []).markers, [comments.data]);
  const title = share.title ?? "Untitled";

  async function confirmRevoke() {
    setRevokeBusy(true);
    try {
      const { revoked } = await api.shares.revoke(share.token);
      if (revoked) {
        toast({ title: "Link revoked", tone: "success" });
        onRevoked();
      } else {
        toast({ title: "Link was not revoked", description: "It may already be gone. Reload the page.", tone: "error" });
        setRevoking(false);
      }
    } catch (err) {
      toast({ title: "Could not revoke the link", description: errorMessage(err), tone: "error" });
    } finally {
      setRevokeBusy(false);
    }
  }

  function fork() {
    if (circuit) {
      router.push(labHref(circuit));
    } else if (code) {
      setCodeHandoff({ mode: code.framework, source: code.code });
      router.push("/code");
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="break-words text-title font-medium text-ink">{title}</h1>
          <p className="mt-1 text-small text-ink-2">
            {share.ownerName ?? "Unnamed"} · {formatDate(share.createdAt)} ·{" "}
            {circuit ? "Circuit" : `Code, ${code?.framework ?? ""}`}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button variant="primary" size="sm" icon={circuit ? "map" : "file"} onClick={fork}>
            {circuit ? "Fork to my lab" : "Fork to /code"}
          </Button>
          {circuit && bounds && <ExportMenu circuit={circuit} qubits={bounds.qubits} fileName={title} />}
          {share.mine && (
            <Button variant="danger" size="sm" onClick={() => setRevoking(true)}>
              Revoke
            </Button>
          )}
        </div>
      </header>

      {circuit && (
        <CircuitFigure circuit={circuit} qubits={bounds?.qubits} title={title} markers={markers} />
      )}
      {code && <CodeBlock code={code.code} language="python" title={code.framework} />}

      <Comments token={share.token} signedIn={signedIn} bounds={bounds} comments={comments} />

      <Dialog
        open={revoking}
        onClose={() => (revokeBusy ? undefined : setRevoking(false))}
        size="sm"
        title="Revoke this link?"
        description="Anyone who has it will see a not-found page. Forks they already made stay."
        footer={
          <>
            <Button size="sm" onClick={() => setRevoking(false)} disabled={revokeBusy}>
              Cancel
            </Button>
            <Button variant="danger" size="sm" loading={revokeBusy} onClick={() => void confirmRevoke()}>
              Revoke
            </Button>
          </>
        }
      >
        <p className="text-small text-ink-2">{title}</p>
      </Dialog>
    </div>
  );
}
