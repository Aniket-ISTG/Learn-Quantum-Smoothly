"use client";

import type { CodeRunResult, Framework, ReasonV4, SubmissionResultV4 as Result } from "@/lib/api/types";
import { openTutor, publishTutorContext } from "@/lib/ai/tutor-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";

export const REASON_MESSAGE: Record<ReasonV4, string> = {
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
  oracle_modified: "The oracle columns were changed. Keep them as given",
  wrong_value: "The numbers your function returned do not meet the target",
};

export interface SubmittedCode {
  framework: Framework;
  source: string;
}

function lastRunOf(result: Result, framework: Framework): CodeRunResult | null {
  if (!result.run) return null;
  return {
    kind: "python",
    framework,
    ok: result.passed,
    exitCode: null,
    stdout: result.run.stdout,
    stderr: result.run.stderr,
    truncated: result.run.truncated,
    timedOut: result.run.timedOut,
    durationMs: 0,
    error: null,
    cellOffsets: null,
  };
}

export function SubmissionResult({
  result,
  challengeTitle,
  submitted,
}: {
  result: Result;
  challengeTitle: string;
  submitted?: SubmittedCode | null;
}) {
  function askWhy() {
    if (submitted) {
      publishTutorContext({
        code: { framework: submitted.framework, source: submitted.source, lastRun: lastRunOf(result, submitted.framework) },
      });
    }
    openTutor({
      mode: "explain",
      prompt: `My submission to the challenge "${challengeTitle}" failed. Why? Do not give me the full solution.`,
    });
  }

  const passedCount = result.cases.filter((c) => c.passed).length;
  return (
    <section aria-label="Submission result" className="flex flex-col gap-3 rounded-lg border border-line bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2" role="status">
          <Icon name={result.passed ? "check" : "alert"} className={result.passed ? "text-positive" : "text-negative"} />
          <h3 className="text-sub font-medium text-ink">{result.passed ? "Passed" : "Failed"}</h3>
          <Badge>
            {passedCount}/{result.cases.length} cases · score {Math.round(result.score * 100)}%
          </Badge>
        </div>
        {!result.passed && (
          <Button size="sm" icon="message" onClick={askWhy}>
            Ask Ket why
          </Button>
        )}
      </div>

      <table className="w-full border-collapse text-small">
        <caption className="sr-only">Per-case results</caption>
        <thead>
          <tr className="text-left text-small text-ink-2">
            <th scope="col" className="py-1 pr-2 font-normal">Case</th>
            <th scope="col" className="py-1 pr-2 font-normal">Result</th>
            <th scope="col" className="py-1 font-normal">Reason</th>
          </tr>
        </thead>
        <tbody>
          {result.cases.map((c, i) => (
            <tr key={c.id} className="border-t border-line align-top">
              <td className="py-2 pr-2 text-ink">{c.visible ? `Visible ${c.id}` : `Hidden ${i + 1}`}</td>
              <td className="py-2 pr-2">
                <span className={c.passed ? "text-positive" : "text-negative"}>{c.passed ? "Passed" : "Failed"}</span>
              </td>
              <td className="py-2 text-ink-2">{c.passed ? "" : (REASON_MESSAGE[c.reason] ?? c.message)}</td>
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
            <pre aria-label="Standard output" className="max-h-40 overflow-auto rounded-md border border-line bg-sunken p-3 font-mono text-small text-ink">
              {result.run.stdout}
            </pre>
          )}
          {result.run.stderr && (
            <pre aria-label="Standard error" className="max-h-40 overflow-auto rounded-md border border-negative/45 bg-card p-3 font-mono text-small text-negative">
              {result.run.stderr}
            </pre>
          )}
        </div>
      )}
    </section>
  );
}
