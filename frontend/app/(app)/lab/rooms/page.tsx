import type { Metadata } from "next";
import { PageHeader, ReadingPage } from "@/components/shell/page-header";
import { RoomsView } from "@/components/collab/rooms-view";

export const metadata: Metadata = { title: "Co-edit" };

export default function RoomsPage() {
  return (
    <ReadingPage>
      <PageHeader
        title="Co-edit"
        description="Build one circuit together. Up to 8 people edit the same lab live."
      />
      <RoomsView />
    </ReadingPage>
  );
}
