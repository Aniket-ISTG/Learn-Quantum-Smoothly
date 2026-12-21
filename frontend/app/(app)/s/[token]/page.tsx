import type { Metadata } from "next";
import { ReadingPage } from "@/components/shell/page-header";
import { SharedView } from "@/components/share/shared-view";

export const metadata: Metadata = { title: "Shared circuit" };

export default async function SharedPage(props: { params: Promise<{ token: string }> }) {
  const { token } = await props.params;
  return (
    <ReadingPage>
      <div className="mx-auto w-full max-w-[960px]">
        <SharedView token={token} />
      </div>
    </ReadingPage>
  );
}
