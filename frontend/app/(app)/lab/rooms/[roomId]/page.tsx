import type { Metadata } from "next";
import { LabWorkspace } from "@/components/lab/lab-workspace";

export const metadata: Metadata = { title: "Co-edit" };

export default async function RoomPage(props: { params: Promise<{ roomId: string }> }) {
  const { roomId } = await props.params;
  // LabWorkspace owns the loading, not-a-member (404) and full (409) states: it is the only caller of useRoom,
  // so the page never opens a second live channel.
  return <LabWorkspace roomId={roomId} />;
}
