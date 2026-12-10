import type { Metadata } from "next";
import { LabWorkspace } from "@/components/lab/lab-workspace";

export const metadata: Metadata = { title: "Lab · Qubit Lab" };

export default function LabPage() {
  return <LabWorkspace />;
}
