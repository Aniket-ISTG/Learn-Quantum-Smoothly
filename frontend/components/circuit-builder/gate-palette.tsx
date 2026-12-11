"use client";

import { PALETTE_GROUPS } from "@/lib/circuit-builder/gates";
import type { DragPayload, GateKey, GatePaletteProps, GateSourceProps } from "@/lib/circuit-builder/types";
import { chain, useGateHint } from "./gate-hint";
import { GateTile } from "./gate-tile";

function PaletteButton({
  gate,
  armed,
  sourceProps,
  onArm,
}: {
  gate: GateKey;
  armed: boolean;
  sourceProps: (payload: DragPayload) => GateSourceProps;
  onArm: (gate: GateKey) => void;
}) {
  const { hintHandlers, hint } = useGateHint(gate, { side: "right" });
  const source = sourceProps({ kind: "palette", gate });
  return (
    <>
      <button
        type="button"
        aria-pressed={armed}
        className={`group flex size-10 shrink-0 cursor-grab items-center justify-center rounded-sm transition-colors duration-150 ease-out active:cursor-grabbing ${
          armed ? "bg-accent-soft" : "hover:bg-accent-soft"
        }`}
        {...source}
        onPointerDown={chain(hintHandlers.onPointerDown, source.onPointerDown)}
        onPointerEnter={hintHandlers.onPointerEnter}
        onPointerLeave={hintHandlers.onPointerLeave}
        onFocus={hintHandlers.onFocus}
        onBlur={hintHandlers.onBlur}
        onClick={() => onArm(gate)}
      >
        <GateTile gate={gate} tone={armed ? "armed" : "idle"} />
      </button>
      {hint}
    </>
  );
}

export function GatePalette({ armed, sourceProps, onArm }: GatePaletteProps) {
  const armedGate = armed?.kind === "palette" ? armed.gate : null;
  return (
    <div className="w-full space-y-6">
      {PALETTE_GROUPS.map((group) => (
        <div key={group.title}>
          <p className="mb-2 text-small text-ink-2">{group.title}</p>
          <div className="flex max-w-[184px] flex-wrap gap-2">
            {group.gates.map((gate) => (
              <PaletteButton
                key={gate}
                gate={gate}
                armed={armedGate === gate}
                sourceProps={sourceProps}
                onArm={onArm}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
