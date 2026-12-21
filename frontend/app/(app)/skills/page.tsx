import { Suspense } from "react";
import type { Metadata } from "next";
import { PageHeader, ReadingPage } from "@/components/shell/page-header";
import { SkillMapView } from "@/components/skills/skill-map";

export const metadata: Metadata = { title: "Skill map" };

export default function SkillsPage() {
  return (
    <ReadingPage>
      <PageHeader
        title="Skill map"
        description="Each concept with your recent answers. Select one to light up everything it builds on."
      />
      <Suspense fallback={null}>
        <SkillMapView />
      </Suspense>
    </ReadingPage>
  );
}
