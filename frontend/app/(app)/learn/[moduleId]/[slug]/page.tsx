import { notFound } from "next/navigation";
import { LESSON_OUTLINE } from "@/content/curriculum";
import { getLesson } from "@/content/index";
import { LessonView } from "@/components/learn/lesson-view";

export const dynamicParams = false;

export function generateStaticParams() {
  return LESSON_OUTLINE.map((o) => {
    const i = o.id.indexOf("/");
    return { moduleId: o.id.slice(0, i), slug: o.id.slice(i + 1) };
  });
}

export default async function LessonPage(props: { params: Promise<{ moduleId: string; slug: string }> }) {
  const { moduleId, slug } = await props.params;
  const lesson = getLesson(moduleId, slug);
  if (!lesson) notFound();
  return <LessonView lessonId={lesson.id} />;
}
