"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { ApiError, errorMessage } from "@/lib/api/client";
import type { QuirkCircuit } from "@/lib/circuit-builder/types";
import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/field";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";

const PLACEHOLDER = `OPENQASM 2.0;
include "qelib1.inc";
qreg q[2];
h q[0];
cx q[0],q[1];`;

function importMessage(e: unknown): string {
  const base = errorMessage(e);
  if (
    e instanceof ApiError &&
    (e.code === "INVALID_QASM" || e.code === "UNSUPPORTED_QASM") &&
    e.line !== undefined &&
    !/line/i.test(base)
  ) {
    return `${base} (line ${e.line})`;
  }
  return base;
}

export function ImportQasmDialog({
  open,
  onClose,
  onImport,
}: {
  open: boolean;
  onClose(): void;
  onImport(c: QuirkCircuit): string | null;
}) {
  const { toast } = useToast();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function close() {
    if (busy) return;
    setError(null);
    onClose();
  }

  async function submit() {
    if (!text.trim()) {
      setError("Paste an OpenQASM 2 program first.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api.circuit.import({ qasm: text });
      const problem = onImport(res.circuit);
      if (problem) {
        setError(problem);
        return;
      }
      for (const w of res.warnings) {
        toast({ title: "Import warning", description: w, tone: "info" });
      }
      toast({
        title: "Circuit imported",
        description: `${res.qubits} qubit${res.qubits === 1 ? "" : "s"}`,
        tone: "success",
      });
      setText("");
      onClose();
    } catch (e) {
      setError(importMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      title="Import OpenQASM 2"
      description="Replaces the current circuit. Use undo in the toolbar to get it back."
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={close} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" icon="upload" loading={busy} onClick={submit}>
            Import
          </Button>
        </>
      }
    >
      <Field label="OpenQASM 2 program" htmlFor="import-qasm-text" error={error ?? undefined}>
        <Textarea
          id="import-qasm-text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={PLACEHOLDER}
          rows={12}
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "import-qasm-text-error" : undefined}
          className="bg-sunken! py-2 font-mono text-small"
        />
      </Field>
    </Dialog>
  );
}
