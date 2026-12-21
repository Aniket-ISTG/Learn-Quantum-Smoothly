"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, ButtonLink } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { useMe } from "@/lib/api/use-resource";
import { useSession } from "@/lib/auth/use-session";

export function UserMenu() {
  const session = useSession();
  const { role } = useMe();
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const items = () =>
    Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? []);

  function onMenuKey(e: React.KeyboardEvent) {
    const list = items();
    if (list.length === 0) return;
    const i = list.indexOf(document.activeElement as HTMLElement);
    let next = -1;
    if (e.key === "ArrowDown") next = (i + 1) % list.length;
    else if (e.key === "ArrowUp") next = (i - 1 + list.length) % list.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = list.length - 1;
    if (next < 0) return;
    e.preventDefault();
    list[next].focus();
  }

  function onBlurCapture(e: React.FocusEvent) {
    const to = e.relatedTarget as Node | null;
    if (to && !wrapRef.current?.contains(to)) setOpen(false);
  }

  useEffect(() => {
    if (open) items()[0]?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (session.status === "loading") {
    return <div aria-hidden="true" className="size-8 rounded-full bg-raised" />;
  }
  if (session.status !== "signed-in" || !session.user) {
    return (
      <ButtonLink href="/login" size="sm" variant="secondary">
        Sign in
      </ButtonLink>
    );
  }

  const label = session.user.name ?? session.user.email ?? "Account";
  const initial = label.charAt(0).toUpperCase();

  async function onSignOut() {
    setOpen(false);
    try {
      await session.signOut();
    } catch {
      toast({ title: "Could not sign out", description: "Check your connection and try again.", tone: "error" });
      return;
    }
    router.replace("/");
  }

  return (
    <div ref={wrapRef} className="relative" onBlur={onBlurCapture}>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account menu, ${label}`}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex size-8 items-center justify-center rounded-full border border-line bg-raised font-mono text-small text-ink transition-colors duration-150 hover:border-line-strong"
      >
        {initial}
      </button>
      {open && (
        <div
          ref={menuRef}
          role="menu"
          onKeyDown={onMenuKey}
          className="enter absolute right-0 top-10 z-50 w-64 rounded-lg border border-line bg-card p-2 shadow-float"
        >
          <div className="px-2 py-1">
            <p className="truncate text-body font-medium text-ink">{label}</p>
            {session.user.name && session.user.email && (
              <p className="truncate text-small text-ink-2">{session.user.email}</p>
            )}
            {role && <p className="font-mono text-meta text-ink-3">{role}</p>}
          </div>
          <div className="mt-2 border-t border-line pt-2">
            <Button
              role="menuitem"
              variant="ghost"
              size="md"
              icon="log-out"
              onClick={onSignOut}
              className="w-full justify-start hover:bg-accent-soft hover:text-ink"
            >
              Sign out
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
