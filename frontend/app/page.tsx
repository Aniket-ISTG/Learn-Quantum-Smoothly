import { Hero } from "@/components/landing/hero";
import {
  Capabilities,
  CtaBand,
  CurriculumStrip,
  Features,
  ProofStrip,
  SiteFooter,
  SiteHeader,
} from "@/components/landing/sections";

export default function RootPage() {
  return (
    <div className="min-h-dvh bg-paper text-ink">
      <SiteHeader />
      <main>
        <Hero />
        <ProofStrip />
        <Features />
        <CurriculumStrip />
        <Capabilities />
        <CtaBand />
      </main>
      <SiteFooter />
    </div>
  );
}
