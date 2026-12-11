import type { Metadata } from "next";
import "./globals.css";
import { newsreader, plexMono, plexSans } from "./fonts";
import { ToastProvider } from "@/components/ui/toast";
import { CommandPalette } from "@/components/shell/command-palette";
import { TutorDock } from "@/components/tutor/tutor-dock";

export const metadata: Metadata = {
  title: {
    default: "qMentor · learn quantum computing by building circuits",
    template: "%s · qMentor",
  },
  description:
    "Lessons, a circuit lab, code and graded challenges for learning quantum computing",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${plexSans.variable} ${plexMono.variable} ${newsreader.variable}`}
      data-scroll-behavior="smooth"
      suppressHydrationWarning
    >
      <body className="bg-page text-ink font-sans antialiased">
        <ToastProvider>{children}</ToastProvider>
        <CommandPalette />
        <TutorDock />
      </body>
    </html>
  );
}
