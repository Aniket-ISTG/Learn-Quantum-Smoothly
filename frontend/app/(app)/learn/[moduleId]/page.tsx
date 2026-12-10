import { notFound } from "next/navigation";
import { MODULE_IDS, type ModuleId } from "@/content/types";
import { moduleById } from "@/content/curriculum";
import { ModuleOverview } from "@/components/learn/module-overview";

export const dynamicParams = false;

export function generateStaticParams() {
  return MODULE_IDS.map((moduleId) => ({ moduleId }));
}

export default async function ModulePage(props: { params: Promise<{ moduleId: string }> }) {
  const { moduleId } = await props.params;
  if (!(MODULE_IDS as readonly string[]).includes(moduleId) || !moduleById(moduleId as ModuleId)) notFound();
  return <ModuleOverview moduleId={moduleId as ModuleId} />;
}
