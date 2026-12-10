import { ReadingPage } from "@/components/shell/page-header";
import { ClassAnalytics } from "@/components/instructor/class-analytics";

export default async function ClassAnalyticsPage(props: { params: Promise<{ classId: string }> }) {
  const { classId } = await props.params;
  return (
    <ReadingPage>
      <ClassAnalytics classId={classId} />
    </ReadingPage>
  );
}
