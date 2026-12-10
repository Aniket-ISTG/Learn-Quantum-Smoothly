import type { Metadata } from "next";
import { CodeWorkspace } from "@/components/code/code-workspace";

export const metadata: Metadata = { title: "Code · Qubit Lab" };

export default function CodePage() {
  return <CodeWorkspace />;
}
