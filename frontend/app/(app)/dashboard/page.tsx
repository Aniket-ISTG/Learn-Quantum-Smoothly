import { PageHeader, ReadingPage } from "@/components/shell/page-header";
import { DashboardView } from "@/components/dashboard/dashboard-view";

export default function DashboardPage() {
  return (
    <ReadingPage>
      <PageHeader title="Your progress" />
      <DashboardView />
    </ReadingPage>
  );
}
