"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { ApiError, errorMessage } from "@/lib/api/client";
import type { ExportResponse } from "@/lib/api/types";
import type { QuirkCircuit } from "@/lib/circuit-builder/types";
import { setCodeHandoff } from "@/lib/handoff";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CodeBlock } from "@/components/ui/code-block";
import { Icon } from "@/components/ui/icon";
import { Skeleton } from "@/components/ui/states";
import { Tabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { ImportQasmDialog } from "./import-qasm-dialog";

type TabId = "qiskit" | "cirq" | "pennylane" | "qasm";

const TABS: { id: TabId; label: string }[] = [
  { id: "qiskit", label: "Qiskit" },
  { id: "cirq", label: "Cirq" },
  { id: "pennylane", label: "PennyLane" },
  { id: "qasm", label: "OpenQASM 2" },
];

const DEBOUNCE_MS = 400;

type Settled =
  | { key: string; data: ExportResponse; error: null }
  | { key: string; data: null; error: ApiError | Error };

function describeError(e: ApiError | Error): string {
  if (e instanceof ApiError && e.code === "UNSUPPORTED_GATE") {
    const where: string[] = [];
    if (e.line === undefined && e.col !== undefined) where.push(`column ${e.col + 1}`);
    if (e.wire !== undefined) where.push(`wire ${e.wire}`);
    const base = errorMessage(e);
    return where.length && !/column|wire/i.test(base)
      ? `${base} (${where.join(", ")})`
      : base;
  }
  return errorMessage(e);
}

export function ExportPanel({
  circuit,
  qubits,
  isEmpty,
  onImport,
}: {
  circuit: QuirkCircuit;
  qubits: number;
  isEmpty: boolean;
  onImport(c: QuirkCircuit): string | null;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [tab, setTab] = useState<TabId>("qiskit");
  const [importOpen, setImportOpen] = useState(false);
  const [settled, setSettled] = useState<Settled | null>(null);
  const [retry, setRetry] = useState(0);

  const key = useMemo(
    () => JSON.stringify({ circuit, qubits, retry }),
    [circuit, qubits, retry],
  );

  useEffect(() => {
    if (isEmpty) return;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      api.circuit
        .export({ circuit, qubits })
        .then((data) => {
          if (!ctrl.signal.aborted) setSettled({ key, data, error: null });
        })
        .catch((e: unknown) => {
          if (ctrl.signal.aborted) return;
          setSettled({ key, data: null, error: e instanceof Error ? e : new Error(String(e)) });
        });
    }, DEBOUNCE_MS);
    return () => {
      ctrl.abort();
      clearTimeout(timer);
    };
  }, [circuit, qubits, isEmpty, key]);

  const current = settled && settled.key === key ? settled : null;
  const loading = !isEmpty && current === null;
  const data = current?.data ?? null;
  const error = current?.error ?? null;

  const source = data ? (tab === "qasm" ? data.qasm : data.code[tab]) : "";

  function onDownload() {
    if (!data) return;
    const isQasm = tab === "qasm";
    const blob = new Blob([source], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = isQasm ? "circuit.qasm" : "circuit.py";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  async function onCopy() {
    try {
      await navigator.clipboard.writeText(source);
      toast({ title: "Copied", tone: "success" });
    } catch {
      toast({ title: "Copy failed", tone: "error" });
    }
  }

  function onOpenInCode() {
    if (!data) return;
    setCodeHandoff({ mode: tab === "qasm" ? "qasm" : tab, source });
    router.push("/code");
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Tabs
          tabs={TABS}
          value={tab}
          onChange={(id) => setTab(id as TabId)}
          ariaLabel="Export format"
          idPrefix="export"
        />
        <div className="flex items-center gap-2">
          <Button size="sm" icon="upload" onClick={() => setImportOpen(true)}>
            Import QASM
          </Button>
        </div>
      </div>

      <div
        role="tabpanel"
        id={`export-panel-${tab}`}
        aria-labelledby={`export-tab-${tab}`}
        className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto"
      >
        {isEmpty ? (
          <p className="rounded-md border border-dashed border-line px-4 py-6 text-center text-small text-fg-muted">
            Nothing to export yet. Add a gate to the circuit.
          </p>
        ) : loading ? (
          <div role="status" aria-busy="true" className="flex flex-col gap-2">
            <span className="sr-only">Generating code</span>
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-5/6" />
            <Skeleton className="h-4 w-1/2" />
          </div>
        ) : error ? (
          <div role="alert" className="flex flex-col gap-2 rounded-md border border-danger/45 bg-danger/10 px-4 py-3">
            <p className="flex items-center gap-2 text-body font-medium text-danger">
              <Icon name="alert" />
              {error instanceof ApiError && error.code === "UNSUPPORTED_GATE"
                ? "A gate cannot be exported"
                : "Export failed"}
            </p>
            <p className="text-small text-fg-muted">{describeError(error)}</p>
            {error instanceof ApiError && error.code && (
              <p className="font-mono text-caption tabular-nums text-fg-faint">{error.code}</p>
            )}
            <div>
              <Button size="sm" icon="refresh" onClick={() => setRetry((n) => n + 1)}>
                Retry
              </Button>
            </div>
          </div>
        ) : data ? (
          <>
            {data.warnings.length > 0 && (
              <ul
                aria-label="Export warnings"
                className="flex flex-col gap-1 rounded-md border border-warning/45 bg-warning/10 px-3 py-2"
              >
                {data.warnings.map((w, i) => (
                  <li key={i} className="flex items-start gap-2 text-small text-fg-muted">
                    <Badge tone="warning">Warning</Badge>
                    <span>{w}</span>
                  </li>
                ))}
              </ul>
            )}
            <CodeBlock
              code={source}
              language={tab === "qasm" ? "plaintext" : "python"}
              title={TABS.find((t) => t.id === tab)?.label}
              copy={false}
              maxHeight={360}
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" icon="copy" onClick={onCopy}>
                Copy
              </Button>
              <Button size="sm" icon="download" onClick={onDownload}>
                {tab === "qasm" ? "Download circuit.qasm" : "Download circuit.py"}
              </Button>
              <Button size="sm" variant="primary" icon="code" onClick={onOpenInCode}>
                Open in Code
              </Button>
            </div>
          </>
        ) : null}
      </div>

      <ImportQasmDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImport={onImport}
      />
    </div>
  );
}
