import type { Metadata } from "next";
import { ReadingPage } from "@/components/shell/page-header";
import { ClassPage } from "@/components/classes/class-posts";

export const metadata: Metadata = { title: "Class" };

export default async function ClassRoute(props: { params: Promise<{ classId: string }> }) {
  const { classId } = await props.params;
  return (
    <ReadingPage>
      <ClassPage classId={classId} />
    </ReadingPage>
  );
}
