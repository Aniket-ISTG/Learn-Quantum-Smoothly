"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { figureToPng } from "@/lib/figure/canvas";
import { layoutQuirk } from "@/lib/figure/layout";
import { figureToSvg } from "@/lib/figure/svg";
import type { QuirkCircuit } from "@/lib/circuit-builder/types";

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ExportMenu({
  circuit,
  qubits,
  fileName = "circuit",
  disabled = false,
}: {
  circuit: QuirkCircuit;
  qubits: number;
  fileName?: string;
  disabled?: boolean;
}) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const probeRef = useRef<HTMLSpanElement>(null);

  const empty = circuit.cols.length === 0;
  const off = disabled || empty;

  const focusTrigger = () => wrapRef.current?.querySelector<HTMLElement>("[data-export-trigger]")?.focus();

  const items = () =>
    Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? []);

  useEffect(() => {
    if (open) items()[0]?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        focusTrigger();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function onMenuKey(e: React.KeyboardEvent) {
    const list = items();
    if (list.length === 0) return;
    const i = list.indexOf(document.activeElement as HTMLElement);
    let next = -1;
    if (e.key === "ArrowDown") next = (i + 1) % list.length;
    else if (e.key === "ArrowUp") next = (i - 1 + list.length) % list.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = list.length - 1;
    if (next < 0) return;
    e.preventDefault();
    list[next].focus();
  }

  function onBlurCapture(e: React.FocusEvent) {
    const to = e.relatedTarget as Node | null;
    if (to && !wrapRef.current?.contains(to)) setOpen(false);
  }

  async function run(kind: "svg" | "png") {
    setOpen(false);
    focusTrigger();
    const model = layoutQuirk(circuit, qubits);
    if ("error" in model) {
      toast({ title: "Could not export", description: model.error, tone: "error" });
      return;
    }
    const fontFamily = probeRef.current ? getComputedStyle(probeRef.current).fontFamily : undefined;
    setBusy(true);
    try {
      if (kind === "svg") {
        const svg = figureToSvg(model, { fontFamily, title: "Quantum circuit" });
        save(new Blob([svg], { type: "image/svg+xml" }), `${fileName}.svg`);
      } else {
        save(await figureToPng(model, { scale: 2, fontFamily }), `${fileName}.png`);
      }
    } catch (err) {
      toast({
        title: "Could not export",
        description: err instanceof Error ? err.message : "Try again.",
        tone: "error",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div ref={wrapRef} className="relative" onBlur={onBlurCapture}>
      <span ref={probeRef} aria-hidden="true" className="font-mono pointer-events-none absolute size-0 overflow-hidden" />
      <Button
        size="sm"
        icon="download"
        disabled={off}
        loading={busy}
        aria-haspopup="menu"
        aria-expanded={open}
        title={empty ? "Add a gate to export" : undefined}
        onClick={() => setOpen((o) => !o)}
        data-export-trigger=""
      >
        Export
      </Button>
      {open && (
        <div
          ref={menuRef}
          role="menu"
          onKeyDown={onMenuKey}
          className="enter absolute right-0 top-10 z-50 w-48 rounded-lg border border-line bg-card p-2 shadow-float"
        >
          <Button role="menuitem" variant="ghost" size="md" icon="file" onClick={() => run("svg")} className="w-full justify-start hover:bg-accent-soft hover:text-ink">
            Download SVG
          </Button>
          <Button role="menuitem" variant="ghost" size="md" icon="image" onClick={() => run("png")} className="w-full justify-start hover:bg-accent-soft hover:text-ink">
            Download PNG (2x)
          </Button>
        </div>
      )}
    </div>
  );
}
