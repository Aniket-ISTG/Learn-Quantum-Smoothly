import { Hero } from "@/components/landing/hero";
import {
  Bento,
  Capabilities,
  CtaBand,
  CurriculumStrip,
  SiteFooter,
  SiteHeader,
  ProofStrip,
} from "@/components/landing/sections";

export default function RootPage() {
  return (
    <div className="min-h-dvh bg-bg text-fg">
      <SiteHeader />
      <main>
        <Hero />
        <ProofStrip />
        <Bento />
        <CurriculumStrip />
        <Capabilities />
        <CtaBand />
      </main>
      <SiteFooter />
    </div>
  );
}
