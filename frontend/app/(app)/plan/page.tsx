import type { Metadata } from "next";
import { PageHeader, ReadingPage } from "@/components/shell/page-header";
import { StudyPlanView } from "@/components/plan/study-plan-view";

export const metadata: Metadata = { title: "Study plan" };

export default function PlanPage() {
  return (
    <ReadingPage>
      <PageHeader title="Study plan" />
      <StudyPlanView />
    </ReadingPage>
  );
}
