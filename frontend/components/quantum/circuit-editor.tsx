"use client";

import { CircuitBuilder } from "@/components/circuit-builder/circuit-builder";

export function CircuitEditor({ initialCircuit }: { initialCircuit?: string }) {
  return (
    <div className="w-full rounded-2xl border border-cyan-100 overflow-hidden bg-white shadow-md">
      <CircuitBuilder initialCircuit={initialCircuit} />
    </div>
  );
}
