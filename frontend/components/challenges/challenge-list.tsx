"use client";

import { useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/api/client";
import { useResource } from "@/lib/api/use-resource";
import type { ChallengeSummary } from "@/lib/api/types";
import { MODULES, moduleById } from "@/content/curriculum";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";
import { Tabs } from "@/components/ui/tabs";

type Difficulty = "all" | ChallengeSummary["difficulty"];

const DIFFICULTY_TABS: { id: Difficulty; label: string }[] = [
  { id: "all", label: "All" },
  { id: "intro", label: "intro" },
  { id: "core", label: "core" },
  { id: "stretch", label: "stretch" },
];

const TONE = { intro: "success", core: "accent", stretch: "violet" } as const;

export function ChallengeList() {
  const [moduleId, setModuleId] = useState("");
  const [difficulty, setDifficulty] = useState<Difficulty>("all");
  const res = useResource("challenges:list", () => api.challenges.list(), {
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
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-32" />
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
        <ul
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
          role="tabpanel"
          id={`challenge-difficulty-panel-${difficulty}`}
          aria-labelledby={`challenge-difficulty-tab-${difficulty}`}
        >
          {shown.map((c) => (
            <li key={c.id}>
              <Link href={`/challenges/${encodeURIComponent(c.id)}`} className="block h-full">
                <Card interactive className="flex h-full flex-col gap-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="text-h4 font-semibold text-fg">{c.title}</h2>
                    <Badge tone={TONE[c.difficulty]}>{c.difficulty}</Badge>
                  </div>
                  <p className="text-small text-fg-muted">{moduleById(c.moduleId)?.title ?? c.moduleId}</p>
                  <div className="mt-auto flex items-center gap-2">
                    <Badge>{c.qubits} qubit{c.qubits === 1 ? "" : "s"}</Badge>
                    <Badge>{c.checkType}</Badge>
                  </div>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
