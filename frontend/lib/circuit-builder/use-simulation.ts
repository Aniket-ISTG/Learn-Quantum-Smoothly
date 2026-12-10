"use client";

import { useCallback, useEffect, useState } from "react";
import { postSimulate, toFailure } from "./api";
import type {
  SimulateFailure,
  SimulateRequest,
  SimulateResponse,
  SimulationView,
} from "./types";

const TIMEOUT_MS = 10_000;

interface Settled {
  key: string;
  nonce: number;
  data: SimulateResponse | null;
  error: SimulateFailure | null;
}

export function useSimulation(
  request: SimulateRequest | null,
  delayMs = 250,
): SimulationView {
  const key = request ? JSON.stringify(request) : null;
  const [nonce, setNonce] = useState(0);
  const [settled, setSettled] = useState<Settled | null>(null);
  const [lastData, setLastData] = useState<SimulateResponse | null>(null);

  useEffect(() => {
    if (key === null) return;
    const body = JSON.parse(key) as SimulateRequest;
    const controller = new AbortController();
    let timedOut = false;
    let timeout: ReturnType<typeof setTimeout> | undefined;

    const start = setTimeout(() => {
      timeout = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, TIMEOUT_MS);
      postSimulate(body, controller.signal)
        .then((data) => {
          clearTimeout(timeout);
          setLastData(data);
          setSettled({ key, nonce, data, error: null });
        })
        .catch((e: unknown) => {
          clearTimeout(timeout);
          const aborted = e instanceof Error && e.name === "AbortError";
          if (aborted && !timedOut) return;
          const error: SimulateFailure = aborted
            ? { kind: "timeout", message: "The simulator took too long to respond." }
            : toFailure(e);
          setLastData(null);
          setSettled({ key, nonce, data: null, error });
        });
    }, delayMs);

    return () => {
      clearTimeout(start);
      clearTimeout(timeout);
      controller.abort();
    };
  }, [key, nonce, delayMs]);

  const retry = useCallback(() => setNonce((n) => n + 1), []);

  if (key === null) {
    return { status: "idle", data: null, error: null, retry };
  }
  if (settled && settled.key === key && settled.nonce === nonce) {
    if (settled.error) {
      return { status: "error", data: null, error: settled.error, retry };
    }
    return { status: "success", data: settled.data, error: null, retry };
  }
  return { status: "loading", data: lastData, error: null, retry };
}
