import type { Lesson, LessonId, ModuleId } from "./types";
import { LESSON_OUTLINE } from "./curriculum";
import { LESSONS as FOUNDATIONS } from "./lessons/foundations";
import { LESSONS as SUPERPOSITION } from "./lessons/superposition";
import { LESSONS as ENTANGLEMENT } from "./lessons/entanglement";
import { LESSONS as QUERY } from "./lessons/query";
import { LESSONS as SEARCH } from "./lessons/search";
import { LESSONS as FOURIER } from "./lessons/fourier";
import { LESSONS as VARIATIONAL } from "./lessons/variational";

const byId = new Map<LessonId, Lesson>();
for (const l of [...FOUNDATIONS, ...SUPERPOSITION, ...ENTANGLEMENT, ...QUERY, ...SEARCH, ...FOURIER, ...VARIATIONAL]) {
  byId.set(l.id, l);
}

/** Every lesson, in outline order. Outline ids with no authored lesson are skipped. */
export const ALL_LESSONS: Lesson[] = LESSON_OUTLINE.flatMap((o) => {
  const l = byId.get(o.id);
  return l ? [l] : [];
});

export function getLesson(moduleId: ModuleId | string, slug: string): Lesson | null {
  return byId.get(`${moduleId}/${slug}`) ?? null;
}

export function nextLesson(id: LessonId): Lesson | null {
  const i = ALL_LESSONS.findIndex((l) => l.id === id);
  return i >= 0 ? (ALL_LESSONS[i + 1] ?? null) : null;
}

export function prevLesson(id: LessonId): Lesson | null {
  const i = ALL_LESSONS.findIndex((l) => l.id === id);
  return i > 0 ? ALL_LESSONS[i - 1] : null;
}
