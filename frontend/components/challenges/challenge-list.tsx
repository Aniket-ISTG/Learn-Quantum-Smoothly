"use client";

import { useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/api/client";
import { useResource } from "@/lib/api/use-resource";
import type { ChallengeSummaryV4, CheckTypeV4, Framework } from "@/lib/api/types";
import { MODULES, moduleById } from "@/content/curriculum";
import { ConceptChips } from "@/components/concepts/concept-chips";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";
import { Tabs } from "@/components/ui/tabs";

type Difficulty = "all" | ChallengeSummaryV4["difficulty"];

const DIFFICULTY_TABS: { id: Difficulty; label: string }[] = [
  { id: "all", label: "All" },
  { id: "intro", label: "intro" },
  { id: "core", label: "core" },
  { id: "stretch", label: "stretch" },
];

const CHECK_LABEL: Record<CheckTypeV4, string> = {
  state: "Final state",
  unitary: "Unitary",
  distribution: "Distribution",
  outcome: "Measured outcome",
  expected_cut: "Best-cut share",
  energy: "Ground-state energy",
};

const FRAMEWORK_ORDER: { id: Framework; label: string }[] = [
  { id: "qiskit", label: "Qiskit" },
  { id: "cirq", label: "Cirq" },
  { id: "pennylane", label: "PennyLane" },
];

function frameworkLine(frameworks: Framework[]): string {
  return FRAMEWORK_ORDER.filter((f) => frameworks.includes(f.id))
    .map((f) => f.label)
    .join(" · ");
}

export function ChallengeList() {
  const [moduleId, setModuleId] = useState("");
  const [difficulty, setDifficulty] = useState<Difficulty>("all");
  const res = useResource("challenges:list", () => api.challengesV4.list(), {
    isEmpty: (d) => d.challenges.length === 0,
  });

  const filters = (
    <div className="flex flex-wrap items-end justify-between gap-3 pb-4">
      <div className="w-64 max-w-full">
        <label htmlFor="challenge-module" className="sr-only">
          Module
        </label>
        <Select id="challenge-module" value={moduleId} onChange={(e) => setModuleId(e.target.value)}>
          <option value="">All modules</option>
          {MODULES.map((m) => (
            <option key={m.id} value={m.id}>
              {m.title}
            </option>
          ))}
        </Select>
      </div>
      <Tabs
        tabs={DIFFICULTY_TABS}
        value={difficulty}
        onChange={(id) => setDifficulty(id as Difficulty)}
        ariaLabel="Difficulty"
        idPrefix="challenge-difficulty"
      />
    </div>
  );

  if (res.status === "idle" || res.status === "loading") {
    return (
      <div role="status" aria-busy="true">
        <span className="sr-only">Loading challenges</span>
        {filters}
        <div className="flex flex-col gap-1">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-9" />
          ))}
        </div>
      </div>
    );
  }

  if (res.status === "error") {
    return (
      <ErrorState
        message={res.error ? errorMessage(res.error) : "Could not load challenges."}
        code={res.error?.code}
        onRetry={res.reload}
      />
    );
  }

  const all = res.data?.challenges ?? [];
  if (res.status === "empty" || all.length === 0) {
    return (
      <EmptyState
        icon={<Icon name="trophy" size={24} />}
        title="No challenges yet"
        description="Challenges will appear here once they are published."
      />
    );
  }

  const shown = all.filter(
    (c) => (!moduleId || c.moduleId === moduleId) && (difficulty === "all" || c.difficulty === difficulty),
  );

  return (
    <div>
      {filters}
      {shown.length === 0 ? (
        <EmptyState
          icon={<Icon name="search" size={24} />}
          title="No challenges match these filters"
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setModuleId("");
                setDifficulty("all");
              }}
            >
              Clear filters
            </Button>
          }
        />
      ) : (
        <div
          role="tabpanel"
          id={`challenge-difficulty-panel-${difficulty}`}
          aria-labelledby={`challenge-difficulty-tab-${difficulty}`}
          className="overflow-x-auto rounded-lg border border-line bg-card"
        >
          <table className="w-full border-collapse text-small">
            <caption className="sr-only">Challenges</caption>
            <thead>
              <tr className="border-b border-line text-left text-small text-ink-2">
                <th scope="col" className="h-9 px-4 font-normal">Challenge</th>
                <th scope="col" className="h-9 px-4 font-normal">Difficulty</th>
                <th scope="col" className="h-9 px-4 text-right font-normal">Qubits</th>
                <th scope="col" className="h-9 px-4 font-normal">Frameworks</th>
                <th scope="col" className="h-9 px-4 font-normal">Check</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((c) => (
                <tr key={c.id} className="border-t border-line first:border-t-0 transition-colors duration-150 hover:bg-raised">
                  <td className="px-4 py-2">
                    <Link
                      href={`/challenges/${encodeURIComponent(c.id)}`}
                      className="block rounded-sm text-body font-medium text-ink focus-visible:outline-2 focus-visible:outline-accent"
                    >
                      {c.title}
                    </Link>
                    <span className="block text-small text-ink-2">{moduleById(c.moduleId)?.title ?? c.moduleId}</span>
                    <ConceptChips ids={c.concepts} max={3} className="mt-1" />
                  </td>
                  <td className="px-4">
                    <Badge>{c.difficulty}</Badge>
                  </td>
                  <td className="px-4 text-right font-mono text-meta tabular-nums text-ink-2">{c.qubits}</td>
                  <td className="px-4 text-small text-ink-2">{frameworkLine(c.frameworks)}</td>
                  <td className="px-4">
                    <Badge>{CHECK_LABEL[c.checkType]}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
