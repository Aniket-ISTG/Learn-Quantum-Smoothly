"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ButtonLink } from "@/components/ui/button";
import { Icon, type IconName } from "@/components/ui/icon";
import { Wordmark } from "@/components/ui/wordmark";
import { LESSON_OUTLINE, MODULES, TRACKS } from "@/content/curriculum";
import { useSession } from "@/lib/auth/use-session";
import { useCountUp, useInView } from "@/lib/ui/motion";
import { useStartHref } from "./hero";
import { CircuitDiagram, type DiagramCell } from "./mini-circuit";

function Section({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="border-t border-line py-16 md:py-20">
      <div className="mx-auto max-w-[1200px] px-6">
        <h2 className="max-w-[640px] text-title font-medium text-ink">{title}</h2>
        <div className="mt-10">{children}</div>
      </div>
    </section>
  );
}

export function SiteHeader() {
  const startHref = useStartHref();
  const { status } = useSession();
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-paper">
      <div className="mx-auto flex h-14 max-w-[1200px] items-center justify-between px-6">
        <Link href="/" aria-label="qMentor home" className="inline-flex">
          <Wordmark />
        </Link>
        <nav className="flex shrink-0 items-center gap-2" aria-label="Primary">
          {status !== "signed-in" && (
            <Link
              href="/login"
              className="inline-flex h-8 items-center rounded-md px-3 text-small font-medium text-ink-2 transition-colors duration-150 ease-out hover:text-ink"
            >
              Sign in
            </Link>
          )}
          <ButtonLink href={startHref} variant="primary" size="sm">
            Start learning
          </ButtonLink>
        </nav>
      </div>
    </header>
  );
}

function CountStat({ label, value, start }: { label: string; value: number; start: boolean }) {
  const n = useCountUp(value, { start, durationMs: 600 });
  return (
    <div>
      <div className="font-mono text-title tabular-nums text-ink">{Math.round(n)}</div>
      <div className="mt-1 text-small text-ink-2">{label}</div>
    </div>
  );
}

export function ProofStrip() {
  const [ref, inView] = useInView<HTMLDivElement>();
  return (
    <section className="border-t border-line py-12">
      <div ref={ref} className="mx-auto grid max-w-[1200px] grid-cols-2 gap-8 px-6 md:grid-cols-4">
        <CountStat label="Modules" value={MODULES.length} start={inView} />
        <CountStat label="Lessons" value={LESSON_OUTLINE.length} start={inView} />
        <CountStat label="Learning tracks" value={TRACKS.length} start={inView} />
        <CountStat label="Simulator backends" value={4} start={inView} />
      </div>
    </section>
  );
}

const LAB_FIGURE: DiagramCell[][] = [
  [{ wire: 0, gate: "H", glyph: "box" }],
  [{ wire: 0, gate: "T", glyph: "box" }],
  [
    { wire: 0, gate: "Control", glyph: "control" },
    { wire: 1, gate: "X", glyph: "target" },
  ],
  [{ wire: 1, gate: "H", glyph: "box" }],
];

const MORE: { title: string; copy: string; icon: IconName }[] = [
  {
    title: "Code",
    copy: "Write Qiskit, PennyLane or Cirq and run it, or paste OpenQASM.",
    icon: "code",
  },
  {
    title: "AI tutor",
    copy: "Ask about the lesson or circuit you have open, and get help reading an error.",
    icon: "message",
  },
  {
    title: "Challenges",
    copy: "Build a circuit or write code to a spec. Submissions are graded automatically.",
    icon: "trophy",
  },
  {
    title: "Analytics",
    copy: "See progress per module, weak spots and what to study next.",
    icon: "chart",
  },
];

export function Features() {
  return (
    <Section id="features" title="Everything a learner needs, in one place">
      <div className="grid items-center gap-8 rounded-lg border border-line bg-paper-card p-6 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:p-8">
        <div>
          <Icon name="circuit" className="text-ink-2" />
          <h3 className="mt-3 text-sub font-medium text-ink">Circuit lab</h3>
          <p className="mt-2 max-w-[400px] text-body text-ink-2">
            Drag gates onto wires and watch amplitudes, probabilities and the Bloch sphere update.
          </p>
        </div>
        <div
          aria-hidden="true"
          className="bg-graph flex items-center justify-center overflow-x-auto rounded-md border border-line p-6"
        >
          <CircuitDiagram wires={2} columns={LAB_FIGURE} />
        </div>
      </div>
      <ul className="mt-6 divide-y divide-line border-y border-line">
        {MORE.map((m) => (
          <li key={m.title} className="grid grid-cols-[16px_1fr] gap-x-2 gap-y-1 py-5 md:grid-cols-[16px_160px_1fr] md:gap-x-4">
            <Icon name={m.icon} className="mt-[3px] text-ink-2" />
            <h3 className="text-body font-medium text-ink">{m.title}</h3>
            <p className="col-start-2 text-body text-ink-2 md:col-start-3">{m.copy}</p>
          </li>
        ))}
      </ul>
    </Section>
  );
}

export function CurriculumStrip() {
  return (
    <Section id="curriculum" title={`${TRACKS.length} tracks, ${MODULES.length} modules, ${LESSON_OUTLINE.length} lessons`}>
      <ol className="divide-y divide-line rounded-lg border border-line bg-paper-card">
        {TRACKS.map((t, i) => (
          <li key={t.id} className="grid gap-x-6 gap-y-1 px-5 py-4 md:grid-cols-[32px_240px_1fr]">
            <span className="font-mono text-small tabular-nums text-ink-3">{String(i + 1).padStart(2, "0")}</span>
            <h3 className="text-body font-medium text-ink">{t.title}</h3>
            <p className="text-body text-ink-2">{t.summary}</p>
          </li>
        ))}
      </ol>
    </Section>
  );
}

const CAPS: { label: string; copy: string }[] = [
  { label: "Simulators", copy: "Run the same circuit on Aer, PennyLane, Cirq, and qBraid when configured, and compare the results." },
  { label: "Export", copy: "Turn any circuit into OpenQASM, Qiskit, Cirq or PennyLane code, or import QASM back." },
  { label: "Grading", copy: "Challenges check states, unitaries or output distributions, and tell you why a submission failed." },
  { label: "Progress", copy: "Lessons, quizzes and challenges feed one dashboard that points to the next module." },
  { label: "Classes", copy: "Instructors can create a class and see how each member is progressing." },
];

export function Capabilities() {
  return (
    <Section id="capabilities" title="Built to be checked, not just read">
      <dl className="divide-y divide-line border-y border-line">
        {CAPS.map((c) => (
          <div key={c.label} className="grid gap-2 py-5 md:grid-cols-[240px_1fr]">
            <dt className="text-small font-medium text-ink-2">{c.label}</dt>
            <dd className="text-body text-ink">{c.copy}</dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}

export function CtaBand() {
  const startHref = useStartHref();
  return (
    <section className="border-t border-line py-16 md:py-20">
      <div className="mx-auto max-w-[1200px] px-6">
        <div className="flex flex-wrap items-center justify-between gap-6 rounded-lg border border-line bg-paper-card p-6 md:p-8">
          <h2 className="max-w-[640px] text-title font-medium text-ink">Build your first circuit in a few minutes</h2>
          <ButtonLink href={startHref} variant="primary" size="lg">
            Start learning
          </ButtonLink>
        </div>
      </div>
    </section>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-line py-8">
      <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-4 px-6 text-small text-ink-2">
        <Wordmark mark={false} className="[&_span]:text-body" />
        <nav className="flex gap-4" aria-label="Footer">
          <Link href="/learn" className="transition-colors duration-150 ease-out hover:text-ink">Learn</Link>
          <Link href="/lab" className="transition-colors duration-150 ease-out hover:text-ink">Lab</Link>
          <Link href="/login" className="transition-colors duration-150 ease-out hover:text-ink">Sign in</Link>
        </nav>
      </div>
    </footer>
  );
}
