"use client";

import { useCallback, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { getSupabase, isAuthConfigured } from "@/lib/supabase/client";

export interface SessionUser {
  id: string;
  email: string | null;
  name: string | null;
}

export interface SessionState {
  status: "loading" | "signed-in" | "signed-out" | "unconfigured";
  user: SessionUser | null;
  signOut(): Promise<void>;
}

type Snapshot = Pick<SessionState, "status" | "user">;

function toSnapshot(session: Session | null): Snapshot {
  if (!session) return { status: "signed-out", user: null };
  const meta = session.user.user_metadata as Record<string, unknown> | undefined;
  const raw = meta?.full_name ?? meta?.name;
  return {
    status: "signed-in",
    user: {
      id: session.user.id,
      email: session.user.email ?? null,
      name: typeof raw === "string" && raw ? raw : null,
    },
  };
}

export function useSession(): SessionState {
  const [snap, setSnap] = useState<Snapshot>(
    isAuthConfigured
      ? { status: "loading", user: null }
      : { status: "unconfigured", user: null }
  );

  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase) return;
    let active = true;
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (active) setSnap(toSnapshot(data.session));
      })
      .catch(() => {
        if (active) setSnap({ status: "signed-out", user: null });
      });
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) setSnap(toSnapshot(session));
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  const signOut = useCallback(async () => {
    const supabase = getSupabase();
    if (supabase) await supabase.auth.signOut();
    setSnap({ status: "signed-out", user: null });
  }, []);

  return { status: snap.status, user: snap.user, signOut };
}
