import { notFound } from "next/navigation";
import { MODULE_IDS, type ModuleId } from "@/content/types";
import { moduleById } from "@/content/curriculum";
import { ModuleQuiz } from "@/components/learn/module-quiz";

export const dynamicParams = false;

export function generateStaticParams() {
  return MODULE_IDS.map((moduleId) => ({ moduleId }));
}

export default async function QuizPage(props: { params: Promise<{ moduleId: string }> }) {
  const { moduleId } = await props.params;
  if (!(MODULE_IDS as readonly string[]).includes(moduleId) || !moduleById(moduleId as ModuleId)) notFound();
  return <ModuleQuiz moduleId={moduleId as ModuleId} />;
}
