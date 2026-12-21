import { ReadingPage } from "@/components/shell/page-header";
import { ClassAnalytics } from "@/components/instructor/class-analytics";
import { ClassPosts } from "@/components/classes/class-posts";

export default async function ClassAnalyticsPage(props: { params: Promise<{ classId: string }> }) {
  const { classId } = await props.params;
  return (
    <ReadingPage>
      <ClassAnalytics classId={classId} />
      <div className="mt-10">
        <ClassPosts classId={classId} canPost />
      </div>
    </ReadingPage>
  );
}
