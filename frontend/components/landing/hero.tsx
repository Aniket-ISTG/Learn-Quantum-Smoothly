"use client";

import { ButtonLink } from "@/components/ui/button";
import { useSession } from "@/lib/auth/use-session";
import { MiniCircuit } from "./mini-circuit";

export function useStartHref(): string {
  const { status } = useSession();
  return status === "signed-in" ? "/learn" : "/signup";
}

export function Hero() {
  const startHref = useStartHref();
  return (
    <section className="bg-grid">
      <div className="mx-auto grid max-w-[1200px] items-center gap-12 px-6 py-24 lg:grid-cols-[1.1fr_1fr]">
        <div>
          <p className="hero-reveal text-label text-accent" style={{ "--stagger": "0ms" } as React.CSSProperties}>
            Quantum computing, hands on
          </p>
          <h1
            className="hero-reveal mt-4 text-h1 text-fg md:text-display"
            style={{ "--stagger": "40ms" } as React.CSSProperties}
          >
            Learn quantum by building circuits.
          </h1>
          <p
            className="hero-reveal mt-6 max-w-[520px] text-lead text-fg-muted"
            style={{ "--stagger": "80ms" } as React.CSSProperties}
          >
            Twelve modules from qubits to variational algorithms. Read a lesson, build the circuit,
            run it on a real simulator, and get graded on the result.
          </p>
          <div
            className="hero-reveal mt-8 flex flex-wrap gap-3"
            style={{ "--stagger": "120ms" } as React.CSSProperties}
          >
            <ButtonLink href={startHref} variant="primary" size="lg" icon="chevron-right">
              Start learning
            </ButtonLink>
            <ButtonLink href="/lab" variant="secondary" size="lg" icon="circuit">
              Open the lab
            </ButtonLink>
          </div>
        </div>
        <div className="hero-reveal flex justify-center lg:justify-end" style={{ "--stagger": "160ms" } as React.CSSProperties}>
          <MiniCircuit />
        </div>
      </div>
    </section>
  );
}
