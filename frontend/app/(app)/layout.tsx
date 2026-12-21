import type { ReactNode } from "react";
import { KetShell } from "@/components/ket/ket-shell";
import { TopBar } from "@/components/shell/top-bar";

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-page">
      <TopBar />
      <main className="flex-1 min-h-0 overflow-auto">{children}</main>
      <KetShell />
    </div>
  );
}
