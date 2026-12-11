"use client";

import { ButtonLink } from "@/components/ui/button";
import { MODULES } from "@/content/curriculum";
import { useSession } from "@/lib/auth/use-session";
import { MiniCircuit } from "./mini-circuit";

export function useStartHref(): string {
  const { status } = useSession();
  return status === "signed-in" ? "/learn" : "/signup";
}

export function Hero() {
  const startHref = useStartHref();
  return (
    <section>
      <div className="enter mx-auto grid max-w-[1200px] items-center gap-12 px-6 py-16 md:py-20 lg:min-h-[640px] lg:grid-cols-[5fr_7fr] lg:gap-16">
        <div>
          <h1 className="text-display-sm font-medium text-ink md:text-display">
            Learn quantum by building circuits
          </h1>
          <p className="mt-6 max-w-[480px] text-sub text-ink-2">
            {MODULES.length} modules from qubits to variational algorithms. Read a lesson, build the circuit, run it on a
            simulator, and get graded on the result.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <ButtonLink href={startHref} variant="primary" size="lg">
              Start learning
            </ButtonLink>
            <ButtonLink href="/lab" variant="secondary" size="lg">
              Open the lab
            </ButtonLink>
          </div>
        </div>
        <MiniCircuit />
      </div>
    </section>
  );
}
