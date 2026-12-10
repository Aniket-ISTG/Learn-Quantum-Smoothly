import type { Metadata } from "next";
import "./globals.css";
import { inter, jetbrainsMono } from "./fonts";
import { ToastProvider } from "@/components/ui/toast";
import { CommandPalette } from "@/components/shell/command-palette";
import { TutorDock } from "@/components/tutor/tutor-dock";

export const metadata: Metadata = {
  title: "Qubit Lab — learn quantum algorithms by building them",
  description: "An interactive quantum computing laboratory.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${jetbrainsMono.variable}`}
      data-scroll-behavior="smooth"
      suppressHydrationWarning
    >
      <body className="bg-bg text-fg font-sans antialiased">
        <ToastProvider>{children}</ToastProvider>
        <CommandPalette />
        <TutorDock />
      </body>
    </html>
  );
}
