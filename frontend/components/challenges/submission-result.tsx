"use client";

import type { Reason, SubmissionResult as Result } from "@/lib/api/types";
import { openTutor } from "@/lib/ai/tutor-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";

export const REASON_MESSAGE: Record<Reason, string> = {
  ok: "Correct",
  wrong_state: "The prepared state does not match the target",
  wrong_unitary: "The operation does not match the target on every input",
  wrong_distribution: "The measurement distribution does not match",
  wrong_outcome: "The marked wires did not read the expected bits with probability 0.99 or more",
  has_measurement: "Remove Measure gates: this check compares states",
  wrong_qubit_count: "Your circuit has the wrong number of qubits",
  forbidden_gate: "You used a gate this challenge does not allow",
  too_many_gates: "You used more gates than this challenge allows",
  invalid_circuit: "The circuit could not be read",
  build_error: "Your build() function raised an error",
  no_circuit: "Your code did not return a circuit",
  timeout: "The run took too long and was stopped",
  runtime_error: "Your code failed while running",
  unsupported_gate: "The circuit uses a gate the grader cannot simulate",
};

export function SubmissionResult({ result, challengeTitle }: { result: Result; challengeTitle: string }) {
  const passedCount = result.cases.filter((c) => c.passed).length;
  return (
    <section aria-label="Submission result" className="flex flex-col gap-3 rounded-md border border-line bg-bg-raised p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2" role="status">
          <Icon name={result.passed ? "check" : "alert"} className={result.passed ? "text-success" : "text-danger"} />
          <h3 className="text-h4 font-semibold text-fg">{result.passed ? "Passed" : "Not yet"}</h3>
          <Badge tone={result.passed ? "success" : "danger"}>
            {passedCount}/{result.cases.length} cases · score {Math.round(result.score * 100)}%
          </Badge>
        </div>
        {!result.passed && (
          <Button
            size="sm"
            icon="sparkles"
            onClick={() =>
              openTutor({
                mode: "explain",
                prompt: `My submission to the challenge "${challengeTitle}" failed. Why? Do not give me the full solution.`,
              })
            }
          >
            Ask the tutor why
          </Button>
        )}
      </div>

      <table className="w-full border-collapse text-small">
        <caption className="sr-only">Per-case results</caption>
        <thead>
          <tr className="text-left text-label text-fg-muted">
            <th scope="col" className="py-1 pr-2 font-medium">Case</th>
            <th scope="col" className="py-1 pr-2 font-medium">Result</th>
            <th scope="col" className="py-1 font-medium">Reason</th>
          </tr>
        </thead>
        <tbody>
          {result.cases.map((c, i) => (
            <tr key={c.id} className="border-t border-line align-top">
              <td className="py-1.5 pr-2 text-fg">{c.visible ? `Visible ${c.id}` : `Hidden ${i + 1}`}</td>
              <td className="py-1.5 pr-2">
                <Badge tone={c.passed ? "success" : "danger"}>{c.passed ? "pass" : "fail"}</Badge>
              </td>
              <td className="py-1.5 text-fg-muted">{c.passed ? "" : (REASON_MESSAGE[c.reason] ?? c.message)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {result.run && (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap gap-2">
            {result.run.timedOut && <Badge tone="danger">timed out</Badge>}
            {result.run.truncated && <Badge tone="warning">output truncated</Badge>}
          </div>
          {result.run.stdout && (
            <pre aria-label="Standard output" className="max-h-40 overflow-auto rounded-md border border-line bg-bg-sunken p-3 font-mono text-small text-fg">
              {result.run.stdout}
            </pre>
          )}
          {result.run.stderr && (
            <pre aria-label="Standard error" className="max-h-40 overflow-auto rounded-md border border-danger/45 bg-danger/10 p-3 font-mono text-small text-danger">
              {result.run.stderr}
            </pre>
          )}
        </div>
      )}
    </section>
  );
}
