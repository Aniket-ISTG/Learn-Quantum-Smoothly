import type { ClassAnalytics } from "@/lib/api/types";

export type CsvMember = ClassAnalytics["members"][number];
export type CsvModule = { id: string; title: string };

const DATE = new Intl.DateTimeFormat("en", { dateStyle: "medium" });

function formatDate(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : DATE.format(d);
}

export function memberName(m: CsvMember): string {
  return m.displayName?.trim() || "Unnamed learner";
}

export function csvCell(v: string | number | null): string {
  let s = v === null ? "" : String(v);
  // Neutralise spreadsheet formula injection from learner-controlled names.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function buildCsv(members: CsvMember[], modules: CsvModule[]): string {
  const header = [
    "name",
    "joined",
    "last active",
    "lessons completed",
    "quiz average",
    "challenges passed",
    ...modules.map((m) => m.title),
  ];
  const rows = members.map((m) => [
    memberName(m),
    formatDate(m.joinedAt),
    formatDate(m.lastActiveAt),
    m.lessonsCompleted,
    m.quizAverage === null ? "" : Math.round(m.quizAverage * 100) / 100,
    m.challengesPassed,
    ...modules.map((mod) => m.modules.find((x) => x.moduleId === mod.id)?.status ?? "not-started"),
  ]);
  return [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\n");
}
