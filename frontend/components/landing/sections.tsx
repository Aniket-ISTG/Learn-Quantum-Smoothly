"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import type { CSSProperties, ReactNode, RefObject } from "react";
import { ButtonLink } from "@/components/ui/button";
import { Icon, type IconName } from "@/components/ui/icon";
import { LESSON_OUTLINE, MODULES, TRACKS } from "@/content/curriculum";
import { useSession } from "@/lib/auth/use-session";
import { cn } from "@/lib/ui/cn";
import { useCountUp, useInView as useInViewRaw } from "@/lib/ui/motion";
import { useStartHref } from "./hero";

const noopSubscribe = () => () => {};

// useInViewRaw reports true on the server (no IntersectionObserver) but false on the first
// client render, which changed data-inview during hydration. Hold false until mounted.
function useInView<T extends Element>(opts?: { once?: boolean; rootMargin?: string }): [RefObject<T | null>, boolean] {
  const [ref, inView] = useInViewRaw<T>(opts);
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  return [ref, mounted && inView];
}

function Divider() {
  return <div aria-hidden="true" className="h-px w-full bg-gradient-to-r from-transparent via-line-strong to-transparent" />;
}

function Section({ id, label, title, children }: { id?: string; label: string; title: string; children: ReactNode }) {
  const [ref, inView] = useInView<HTMLElement>({ rootMargin: "0px 0px -10% 0px" });
  return (
    <>
      <Divider />
      <section id={id} ref={ref} data-inview={inView} className="reveal py-24">
        <div className="mx-auto max-w-[1200px] px-6">
          <p className="text-label text-accent">{label}</p>
          <h2 className="mt-3 max-w-[640px] text-h2 text-fg">{title}</h2>
          <div className="mt-12">{children}</div>
        </div>
      </section>
    </>
  );
}

export function SiteHeader() {
  const startHref = useStartHref();
  const { status } = useSession();
  return (
    <header className="surface-glass sticky top-0 z-40 border-x-0 border-t-0">
      <div className="mx-auto flex h-14 max-w-[1200px] items-center justify-between px-6">
        <Link href="/" className="flex min-w-0 items-center gap-2 font-semibold text-fg">
          <span className="gate-single inline-flex size-6 shrink-0 items-center justify-center rounded-sm font-mono text-caption">|ψ⟩</span>
          <span className="whitespace-nowrap max-sm:hidden">Learn Quantum Smoothly</span>
        </Link>
        <nav className="flex shrink-0 items-center gap-2" aria-label="Primary">
          {status !== "signed-in" && (
            <ButtonLink href="/login" variant="ghost" size="sm">
              Sign in
            </ButtonLink>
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
  const n = useCountUp(value, { start });
  return (
    <div>
      <div className="font-mono text-h1 tabular-nums text-fg">{Math.round(n)}</div>
      <div className="mt-1 text-small text-fg-muted">{label}</div>
    </div>
  );
}

export function ProofStrip() {
  const [ref, inView] = useInView<HTMLDivElement>();
  return (
    <section className="py-16">
      <div
        ref={ref}
        data-inview={inView}
        className="reveal mx-auto grid max-w-[1200px] grid-cols-2 gap-8 px-6 md:grid-cols-4"
      >
        <CountStat label="Modules" value={MODULES.length} start={inView} />
        <CountStat label="Lessons" value={LESSON_OUTLINE.length} start={inView} />
        <CountStat label="Learning tracks" value={TRACKS.length} start={inView} />
        <CountStat label="Simulator backends" value={4} start={inView} />
      </div>
    </section>
  );
}

function Mock({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div aria-hidden="true" className={cn("mt-auto rounded-sm border border-line bg-bg-sunken p-3 font-mono text-caption text-fg-muted", className)}>
      {children}
    </div>
  );
}

interface BentoItem {
  title: string;
  copy: string;
  icon: IconName;
  span: string;
  mock: ReactNode;
}

const BENTO: BentoItem[] = [
  {
    title: "Circuit lab",
    copy: "Drag gates onto wires and watch amplitudes, probabilities and the Bloch sphere update.",
    icon: "circuit",
    span: "md:col-span-4",
    mock: (
      <div className="space-y-3">
        {[["H", "gate-single"], ["T", "gate-phase"]].map(([g, c]) => (
          <div key={g} className="relative flex h-7 items-center gap-3">
            <div className="absolute inset-x-0 top-1/2 h-px bg-line-strong" />
            <span className={`${c} relative inline-flex size-7 items-center justify-center rounded-sm`}>{g}</span>
            <span className="gate-measure relative inline-flex size-7 items-center justify-center rounded-sm">M</span>
          </div>
        ))}
      </div>
    ),
  },
  {
    title: "Code",
    copy: "Write Qiskit, PennyLane or Cirq and run it, or paste OpenQASM.",
    icon: "code",
    span: "md:col-span-2",
    mock: <div className="text-accent-2">qc.h(0)<br />qc.cx(0, 1)</div>,
  },
  {
    title: "AI tutor",
    copy: "Ask about the lesson or circuit you have open, and get help reading an error.",
    icon: "sparkles",
    span: "md:col-span-2",
    mock: <div className="text-fg">Why is the output 50/50?</div>,
  },
  {
    title: "Challenges",
    copy: "Build a circuit or write code to a spec. Submissions are graded automatically.",
    icon: "trophy",
    span: "md:col-span-2",
    mock: <div><span className="text-success">pass</span> bell-state</div>,
  },
  {
    title: "Analytics",
    copy: "See progress per module, weak spots and what to study next.",
    icon: "chart",
    span: "md:col-span-2",
    mock: (
      <div className="flex h-8 items-end gap-1">
        {[40, 70, 55, 90].map((h) => (
          <div key={h} className="w-full rounded-sm bg-accent/60" style={{ height: `${h}%` }} />
        ))}
      </div>
    ),
  },
];

export function Bento() {
  return (
    <Section id="features" label="Platform" title="Everything a learner needs, in one place.">
      <div className="grid gap-4 md:grid-cols-6">
        {BENTO.map((b, i) => (
          <div
            key={b.title}
            className={cn("enter flex h-[260px] flex-col rounded-md border border-line bg-bg-raised p-5", b.span)}
            style={{ "--stagger": `${i * 40}ms` } as CSSProperties}
          >
            <Icon name={b.icon} size={20} className="text-accent" />
            <h3 className="mt-3 text-h4 text-fg">{b.title}</h3>
            <p className="mt-1 mb-4 text-small text-fg-muted">{b.copy}</p>
            <Mock>{b.mock}</Mock>
          </div>
        ))}
      </div>
    </Section>
  );
}

export function CurriculumStrip() {
  return (
    <Section id="curriculum" label="Curriculum" title={`${TRACKS.length} tracks, ${MODULES.length} modules, ${LESSON_OUTLINE.length} lessons.`}>
      <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {TRACKS.map((t, i) => (
          <li key={t.id} className="flex min-h-[148px] flex-col rounded-md border border-line bg-bg-raised p-4">
            <span className="font-mono text-caption tabular-nums text-fg-faint">{String(i + 1).padStart(2, "0")}</span>
            <h3 className="mt-2 text-h4 text-fg">{t.title}</h3>
            <p className="mt-1 text-small text-fg-muted">{t.summary}</p>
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
    <Section id="capabilities" label="Capabilities" title="Built to be checked, not just read.">
      <dl className="divide-y divide-line border-y border-line">
        {CAPS.map((c) => (
          <div key={c.label} className="grid gap-2 py-5 md:grid-cols-[240px_1fr]">
            <dt className="text-label text-fg-muted">{c.label}</dt>
            <dd className="text-body text-fg">{c.copy}</dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}

export function CtaBand() {
  const startHref = useStartHref();
  return (
    <Section label="Start" title="Build your first circuit in a few minutes.">
      <ButtonLink href={startHref} variant="primary" size="lg" icon="chevron-right">
        Start learning
      </ButtonLink>
    </Section>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-line py-8">
      <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-4 px-6 text-small text-fg-muted">
        <span>Learn Quantum Smoothly</span>
        <nav className="flex gap-4" aria-label="Footer">
          <Link href="/learn" className="hover:text-fg">Learn</Link>
          <Link href="/lab" className="hover:text-fg">Lab</Link>
          <Link href="/login" className="hover:text-fg">Sign in</Link>
        </nav>
      </div>
    </footer>
  );
}
