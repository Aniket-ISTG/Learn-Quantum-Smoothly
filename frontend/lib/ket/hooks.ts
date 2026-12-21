"use client";

import { useSyncExternalStore } from "react";
import { getKetState, subscribeKet, type KetState } from "./store";

const SERVER_STATE: KetState = {
  open: false,
  request: null,
  mood: "idle",
  moodUntil: null,
  inlineHost: null,
};

export function useKet(): KetState {
  return useSyncExternalStore(subscribeKet, getKetState, () => SERVER_STATE);
}
