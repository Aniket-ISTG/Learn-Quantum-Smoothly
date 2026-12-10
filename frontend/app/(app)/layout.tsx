import type { ReactNode } from "react";
import { TopBar } from "@/components/shell/top-bar";

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="h-dvh flex flex-col overflow-hidden">
      <TopBar />
      <main className="flex-1 min-h-0 overflow-auto">{children}</main>
    </div>
  );
}
