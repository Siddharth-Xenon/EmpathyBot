import type { Metadata } from "next";
import "./welcome/welcome.css";
import { MarketingHeader } from "./welcome/components/MarketingHeader";
import { HeroSection } from "./welcome/components/HeroSection";
import { DivisionSection } from "./welcome/components/DivisionSection";
import { VsSection } from "./welcome/components/VsSection";
import { WorkflowSection } from "./welcome/components/WorkflowSection";
import { CaseloadSection } from "./welcome/components/CaseloadSection";
import { TrustSection } from "./welcome/components/TrustSection";
import { HoodSection } from "./welcome/components/HoodSection";
import { WaitlistSection } from "./welcome/components/WaitlistSection";
import { Icon } from "./welcome/components/ui";

export const metadata: Metadata = {
  title: "EmpathySpace — the AI built for therapy",
  description:
    "Record the session; the AI writes your SOAP note, case conceptualization, and clinical memory — grounded in the transcript. The clinical AI alternative to ChatGPT, built for psychologists.",
};

export default function Home() {
  return (
    <div className="welcome">
      <MarketingHeader />
      <main>
        <HeroSection />
        <DivisionSection />
        <VsSection />
        <WorkflowSection />
        <CaseloadSection />
        <TrustSection />
        <HoodSection />
        <WaitlistSection />
      </main>
      <footer className="mkt-footer">
        <div className="wrap frow">
          <div className="brand">
            <span className="mk" style={{ width: 30, height: 30, borderRadius: 9 }}>
              <Icon name="spa" size={18} />
            </span>
            <span className="wm" style={{ fontSize: 15 }}>EmpathySpace</span>
          </div>
          <span>© 2026 EmpathySpace · The AI built for therapy</span>
        </div>
      </footer>
    </div>
  );
}
