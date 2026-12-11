"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { RefObject } from "react";

const QUERY = "(prefers-reduced-motion: reduce)";

function subscribe(onChange: () => void): () => void {
  const mq = window.matchMedia(QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(QUERY).matches,
    () => false,
  );
}

const noopSubscribe = () => () => {};

/** False on the server and on the first client render, true once mounted. */
function useMounted(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}

/**
 * Server and first client render both report false, so markup that depends on it hydrates
 * cleanly. After mount it is true when the element has been seen, or when motion is reduced or
 * IntersectionObserver is missing.
 */
export function useInView<T extends Element>(
  opts?: { once?: boolean; rootMargin?: string },
): [RefObject<T | null>, boolean] {
  const ref = useRef<T | null>(null);
  const [inView, setInView] = useState(false);
  const reduced = usePrefersReducedMotion();
  const mounted = useMounted();
  const once = opts?.once ?? true;
  const rootMargin = opts?.rootMargin ?? "0px";

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setInView(true);
            if (once) io.disconnect();
          } else if (!once) {
            setInView(false);
          }
        }
      },
      { rootMargin },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [once, rootMargin]);

  const unsupported = typeof IntersectionObserver === "undefined";
  return [ref, mounted && (reduced || unsupported || inView)];
}

/** Shows the target until `start` is true, so server and client output match. */
export function useCountUp(
  target: number,
  opts?: { durationMs?: number; decimals?: number; start?: boolean },
): number {
  const durationMs = opts?.durationMs ?? 900;
  const decimals = opts?.decimals ?? 0;
  const start = opts?.start ?? true;
  const reduced = usePrefersReducedMotion();
  const [value, setValue] = useState(0);
  const jump = reduced || durationMs <= 0;
  const factor = 10 ** decimals;
  const round = (n: number) => Math.round(n * factor) / factor;

  useEffect(() => {
    if (!start) return;
    if (jump) return;
    let raf = 0;
    let t0: number | null = null;
    const step = (now: number) => {
      if (t0 === null) t0 = now;
      const p = Math.min(1, (now - t0) / durationMs);
      const eased = 1 - Math.pow(1 - p, 3);
      setValue(round(target * eased));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, durationMs, decimals, start, jump]);

  return jump || !start ? round(target) : value;
}
