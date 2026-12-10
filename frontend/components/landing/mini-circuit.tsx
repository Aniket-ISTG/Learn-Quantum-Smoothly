import type { CSSProperties } from "react";

// HTML/CSS only. Base styles are the final frame; the loop runs only when motion is allowed.
const CSS = `
.mc-gate { transition: none; }
.mc-bar { transform: scaleY(1); transform-origin: bottom; }
.mc-gate-on { box-shadow: 0 0 0 1px currentColor; }
@media (prefers-reduced-motion: no-preference) {
  .mc-gate { animation: mc-step 4s infinite; animation-delay: var(--stagger, 0ms); box-shadow: none; }
  .mc-bar { animation: mc-fill 4s infinite; }
}
@keyframes mc-step {
  0%, 22% { box-shadow: 0 0 0 1px currentColor; filter: brightness(1.5); }
  28%, 100% { box-shadow: none; filter: none; }
}
@keyframes mc-fill {
  0%, 45% { transform: scaleY(0); }
  60%, 92% { transform: scaleY(1); }
  100% { transform: scaleY(0); }
}
`;

function Gate({ label, cls, step }: { label: string; cls: string; step: number }) {
  return (
    <span
      className={`mc-gate mc-gate-on ${cls} inline-flex size-10 items-center justify-center rounded-sm font-mono text-small`}
      style={{ "--stagger": `${step * 1000}ms` } as CSSProperties}
    >
      {label}
    </span>
  );
}

function Bar({ label }: { label: string }) {
  return (
    <div className="flex flex-1 flex-col items-center gap-2">
      <div className="flex h-24 w-full items-end rounded-sm border border-line bg-bg-sunken">
        <div className="mc-bar h-1/2 w-full rounded-sm bg-accent/70" />
      </div>
      <span className="font-mono text-caption text-fg-muted">{label}</span>
      <span className="font-mono text-caption tabular-nums text-fg">50%</span>
    </div>
  );
}

export function MiniCircuit() {
  return (
    <div
      className="glow-accent w-full max-w-[460px] rounded-md border border-line bg-bg-raised"
      role="img"
      aria-label="Example circuit: Hadamard on qubit 0, CNOT from qubit 0 to qubit 1, then measurement. Outcomes 00 and 11 each have probability 50 percent."
    >
      <style>{CSS}</style>
      <div className="flex h-9 items-center border-b border-line px-4">
        <span className="text-label text-fg-muted">Bell state</span>
      </div>
      <div className="relative px-4 py-6" aria-hidden="true">
        <div className="relative flex h-[88px] flex-col justify-between">
          <div className="absolute inset-x-0 top-5 h-px bg-line-strong" />
          <div className="absolute inset-x-0 bottom-5 h-px bg-line-strong" />
          <div className="absolute left-[139px] top-7 h-5 w-px bg-gate-multi" />
          <div className="relative flex h-10 items-center gap-6">
            <span className="w-8 font-mono text-caption text-fg-faint">q0</span>
            <Gate label="H" cls="gate-single" step={0} />
            <Gate label="●" cls="gate-multi" step={1} />
            <Gate label="M" cls="gate-measure" step={2} />
          </div>
          <div className="relative flex h-10 items-center gap-6">
            <span className="w-8 font-mono text-caption text-fg-faint">q1</span>
            <span className="size-10" />
            <Gate label="X" cls="gate-multi" step={1} />
            <Gate label="M" cls="gate-measure" step={2} />
          </div>
        </div>
      </div>
      <div className="flex gap-3 border-t border-line px-4 py-4" aria-hidden="true">
        <Bar label="00" />
        <Bar label="11" />
      </div>
    </div>
  );
}
