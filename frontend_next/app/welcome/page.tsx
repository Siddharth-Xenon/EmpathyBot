import type { Metadata } from "next";
import "./welcome.css";
import { MarketingHeader } from "./components/MarketingHeader";
import { HeroSection } from "./components/HeroSection";
import { DivisionSection } from "./components/DivisionSection";
import { VsSection } from "./components/VsSection";
import { WorkflowSection } from "./components/WorkflowSection";
import { CaseloadSection } from "./components/CaseloadSection";
import { TrustSection } from "./components/TrustSection";
import { HoodSection } from "./components/HoodSection";
import { WaitlistSection } from "./components/WaitlistSection";
import { Icon } from "./components/ui";

export const metadata: Metadata = {
  title: "EmpathySpace — the AI built for therapy",
  description:
    "Record the session; the AI writes your SOAP note, case conceptualization, and clinical memory — grounded in the transcript. The clinical AI alternative to ChatGPT, built for psychologists.",
};

export default function WelcomePage() {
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
