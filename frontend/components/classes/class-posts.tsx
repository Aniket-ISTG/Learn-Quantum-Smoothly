"use client";

import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/api/client";
import { useResource } from "@/lib/api/use-resource";
import type { ChallengeSummary, ClassPost, ClassPostCreate, ClassSummary, ShareSummary } from "@/lib/api/types";
import { PageHeader } from "@/components/shell/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Markdown } from "@/components/ui/markdown";
import { EmptyState, ErrorState, LoadingBlock } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";

const TITLE_MAX = 120;
const BODY_MAX = 4000;

type Kind = ClassPost["kind"];

function formatDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString();
}

function sortNewest(posts: ClassPost[]): ClassPost[] {
  return [...posts].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

/** The `/classes/[classId]` screen: class name, then the posts. */
export function ClassPage({ classId }: { classId: string }) {
  const cls = useResource<ClassSummary | null>(`class:${classId}`, async () => {
    const { classes } = await api.classes.list();
    return classes.find((c) => c.id === classId) ?? null;
  });
  const role = cls.data?.role;
  return (
    <>
      <PageHeader
        title={cls.data?.name ?? "Class"}
        description={cls.data ? `${cls.data.memberCount} ${cls.data.memberCount === 1 ? "member" : "members"}` : undefined}
      />
      {cls.status === "error" ? (
        <ErrorState
          message={cls.error ? errorMessage(cls.error) : "Could not load this class."}
          code={cls.error?.code}
          onRetry={cls.reload}
        />
      ) : cls.status === "success" && !cls.data ? (
        <EmptyState title="Class not found" description="You are not in this class, or it no longer exists." />
      ) : cls.status === "success" ? (
        <ClassPosts classId={classId} canPost={role === "owner"} />
      ) : (
        <LoadingBlock label="Loading class" lines={3} />
      )}
    </>
  );
}

export function ClassPosts({ classId, canPost }: { classId: string; canPost: boolean }) {
  const { toast } = useToast();
  const posts = useResource<ClassPost[]>(
    `class-posts:${classId}`,
    async () => sortNewest((await api.classes.posts(classId)).posts),
    { isEmpty: (d) => d.length === 0 },
  );
  const [deleting, setDeleting] = useState<ClassPost | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  async function confirmDelete() {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      const { deleted } = await api.classes.removePost(classId, deleting.id);
      if (deleted) {
        toast({ title: "Post deleted", tone: "success" });
        posts.reload();
      } else {
        toast({ title: "Post was not deleted", description: "It may already be gone.", tone: "error" });
        posts.reload();
      }
      setDeleting(null);
    } catch (err) {
      toast({ title: "Could not delete post", description: errorMessage(err), tone: "error" });
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <section aria-labelledby="class-posts-title" className="flex flex-col gap-4">
      <h2 id="class-posts-title" className="text-section font-medium text-ink">
        Posts
      </h2>
      {canPost && <PostComposer classId={classId} onPosted={posts.reload} />}
      {posts.status === "loading" || posts.status === "idle" ? (
        <LoadingBlock label="Loading posts" lines={3} />
      ) : posts.status === "error" ? (
        <ErrorState
          message={posts.error ? errorMessage(posts.error) : "Could not load posts."}
          code={posts.error?.code}
          onRetry={posts.reload}
        />
      ) : posts.status === "empty" || !posts.data ? (
        <EmptyState
          icon={<Icon name="message" size={20} />}
          title="No posts yet"
          description={canPost ? "Post a circuit, a challenge or a note for your class." : "Your instructor has not posted anything."}
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {posts.data.map((p) => (
            <PostRow key={p.id} post={p} canDelete={canPost} onDelete={() => setDeleting(p)} />
          ))}
        </ul>
      )}

      <Dialog
        open={deleting !== null}
        onClose={() => !deleteBusy && setDeleting(null)}
        title="Delete this post?"
        description={deleting ? `"${deleting.title}" will be removed for every member.` : undefined}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleting(null)} disabled={deleteBusy}>
              Cancel
            </Button>
            <Button variant="danger" loading={deleteBusy} onClick={confirmDelete}>
              Delete post
            </Button>
          </>
        }
      >
        <p className="text-small text-ink-2">The shared circuit or challenge itself is not affected.</p>
      </Dialog>
    </section>
  );
}

function PostRow({ post, canDelete, onDelete }: { post: ClassPost; canDelete: boolean; onDelete(): void }) {
  const href =
    post.kind === "circuit" && post.share
      ? post.share.path
      : post.kind === "challenge" && post.challengeId
        ? `/challenges/${encodeURIComponent(post.challengeId)}`
        : null;
  return (
    <li className="rounded-xl border border-line bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-meta text-ink-2">
            <span className="font-mono">{post.kind}</span> · {post.author.displayName ?? "Instructor"} · {formatDate(post.createdAt)}
          </p>
          {href ? (
            <Link href={href} className="text-body font-medium text-accent-ink underline underline-offset-2">
              {post.title}
            </Link>
          ) : (
            <p className="text-body font-medium text-ink">{post.title}</p>
          )}
        </div>
        {canDelete && (
          <Button variant="ghost" size="sm" icon="trash" onClick={onDelete} aria-label={`Delete post ${post.title}`}>
            Delete
          </Button>
        )}
      </div>
      {post.body ? <Markdown className="mt-2 text-ink-2">{post.body}</Markdown> : null}
    </li>
  );
}

function PostComposer({ classId, onPosted }: { classId: string; onPosted(): void }) {
  const { toast } = useToast();
  const [kind, setKind] = useState<Kind>("note");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [shareToken, setShareToken] = useState("");
  const [challengeId, setChallengeId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const shares = useResource<ShareSummary[]>(
    kind === "circuit" ? "shares" : null,
    async () => (await api.shares.list()).shares.filter((s) => s.kind === "circuit"),
  );
  const challenges = useResource<ChallengeSummary[]>(
    kind === "challenge" ? "challenges" : null,
    async () => (await api.challenges.list()).challenges,
  );

  function pickShare(token: string) {
    setShareToken(token);
    const s = shares.data?.find((x) => x.token === token);
    if (s && !title.trim()) setTitle((s.title ?? "").slice(0, TITLE_MAX));
  }

  function pickChallenge(id: string) {
    setChallengeId(id);
    const c = challenges.data?.find((x) => x.id === id);
    if (c && !title.trim()) setTitle(c.title.slice(0, TITLE_MAX));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const t = title.trim();
    const b = body.trim();
    if (!t) return setError("Add a title.");
    if (kind === "note" && !b) return setError("Write the note text.");
    if (kind === "circuit" && !shareToken) return setError("Pick a circuit.");
    if (kind === "challenge" && !challengeId) return setError("Pick a challenge.");
    const req: ClassPostCreate =
      kind === "note"
        ? { kind, title: t, body: b }
        : kind === "circuit"
          ? { kind, title: t, shareToken, ...(b ? { body: b } : {}) }
          : { kind, title: t, challengeId, ...(b ? { body: b } : {}) };
    setBusy(true);
    setError(null);
    try {
      await api.classes.addPost(classId, req);
      toast({ title: "Posted to class", tone: "success" });
      setTitle("");
      setBody("");
      setShareToken("");
      setChallengeId("");
      onPosted();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const noShares = kind === "circuit" && shares.status === "success" && (shares.data?.length ?? 0) === 0;

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3 rounded-xl border border-line bg-card p-4">
      <div className="grid gap-3 sm:grid-cols-[160px_1fr]">
        <Field label="Kind" htmlFor="post-kind">
          <Select
            id="post-kind"
            value={kind}
            disabled={busy}
            onChange={(e) => {
              setKind(e.target.value as Kind);
              setError(null);
            }}
          >
            <option value="note">Note</option>
            <option value="circuit">Circuit</option>
            <option value="challenge">Challenge</option>
          </Select>
        </Field>
        {kind === "circuit" && (
          <Field label="Circuit" htmlFor="post-share">
            {noShares ? (
              <p className="flex h-9 items-center text-small text-ink-2">Share a circuit from the lab first</p>
            ) : shares.status === "error" ? (
              <p role="alert" className="flex h-9 items-center text-small text-negative">
                {shares.error ? errorMessage(shares.error) : "Could not load your links."}
              </p>
            ) : (
              <Select id="post-share" value={shareToken} disabled={busy || shares.status !== "success"} onChange={(e) => pickShare(e.target.value)}>
                <option value="">{shares.status === "success" ? "Pick one of your links" : "Loading"}</option>
                {shares.data?.map((s) => (
                  <option key={s.token} value={s.token}>
                    {(s.title ?? "Untitled") + " · " + formatDate(s.createdAt)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
        {kind === "challenge" && (
          <Field label="Challenge" htmlFor="post-challenge">
            {challenges.status === "error" ? (
              <p role="alert" className="flex h-9 items-center text-small text-negative">
                {challenges.error ? errorMessage(challenges.error) : "Could not load challenges."}
              </p>
            ) : (
              <Select
                id="post-challenge"
                value={challengeId}
                disabled={busy || challenges.status !== "success"}
                onChange={(e) => pickChallenge(e.target.value)}
              >
                <option value="">{challenges.status === "success" ? "Pick a challenge" : "Loading"}</option>
                {challenges.data?.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
        {kind === "note" && (
          <Field label="Title" htmlFor="post-title">
            <Input id="post-title" value={title} maxLength={TITLE_MAX} disabled={busy} onChange={(e) => setTitle(e.target.value)} />
          </Field>
        )}
      </div>
      {kind !== "note" && (
        <Field label="Title" htmlFor="post-title">
          <Input id="post-title" value={title} maxLength={TITLE_MAX} disabled={busy} onChange={(e) => setTitle(e.target.value)} />
        </Field>
      )}
      <Field
        label={kind === "note" ? "Note" : "Note (optional)"}
        htmlFor="post-body"
        hint="Markdown is supported"
        error={error ?? undefined}
      >
        <Textarea id="post-body" rows={4} value={body} maxLength={BODY_MAX} disabled={busy} onChange={(e) => setBody(e.target.value)} />
      </Field>
      <div className="flex items-center justify-between gap-2">
        <Badge tone="neutral">
          <span className="font-mono tabular-nums">{body.length}/{BODY_MAX}</span>
        </Badge>
        <Button type="submit" loading={busy}>
          Post
        </Button>
      </div>
    </form>
  );
}
