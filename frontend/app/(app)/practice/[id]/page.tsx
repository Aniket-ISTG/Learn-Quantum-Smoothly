import type { Metadata } from "next";
import { PageHeader, ReadingPage } from "@/components/shell/page-header";
import { PracticeView } from "@/components/practice/practice-view";

export const metadata: Metadata = { title: "Practice" };

export default async function PracticePage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  return (
    <ReadingPage>
      <div className="mx-auto w-full max-w-[720px]">
        <PageHeader title="Practice" />
        <PracticeView id={id} />
      </div>
    </ReadingPage>
  );
}
