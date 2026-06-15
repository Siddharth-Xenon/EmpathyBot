"use client";

import { Icon, scrollToId } from "./ui";

const WAVE = [10, 20, 32, 16, 40, 26, 38, 14, 24, 40, 18, 34, 44, 16, 30, 40, 20, 36, 12, 30, 44, 24, 18, 38, 28, 40, 16, 26];

const OUTPUTS = [
  { icon: "graphic_eq", label: "Diarized transcript" },
  { icon: "description", label: "SOAP note", grounded: true },
  { icon: "account_tree", label: "Case conceptualization" },
  { icon: "psychology", label: "Clinical memory updated" },
];

// Entrance is CSS-driven (.fade-up) so the server markup matches the first
// client render — no framer-motion initial styles to trip hydration.
export function HeroSection() {
  return (
    <section className="hero" id="top">
      <div className="wrap hero-grid">
        <div>
          <div className="eyebrow fade-up s1">The AI built for therapy</div>
          <h1 className="serif head fade-up s2">
            Record the session.<br />The AI does the rest.
          </h1>
          <p className="lead fade-up s3">
            EmpathySpace is a clinical AI made for psychologists —{" "}
            <b>not a chatbot you have to prompt and re-explain your client to every time.</b>{" "}
            Press record, and it transcribes the session, writes your SOAP note and case
            conceptualization, and remembers every client. Being present is the only part left to you.
          </p>
          <div className="cta-row fade-up s4">
            <a href="#waitlist" className="btn-dark" onClick={(e) => scrollToId(e, "waitlist")}>
              Request early access
            </a>
            <a href="#split" className="btn-ghost" onClick={(e) => scrollToId(e, "split")}>
              See what the AI does <Icon name="arrow_downward" size={18} />
            </a>
          </div>
          <div className="microtrust fade-up s5">
            <Icon name="verified" size={17} color="#7d9b74" /> Grounded in the transcript — it never makes things up.
          </div>
        </div>

        <div className="flow-ai">
          <div className="card rec fade-up s3">
            <div className="rh">
              <div className="rt"><span className="recdot" /> Live session · 34:12</div>
              <span className="youtag"><Icon name="person" size={13} /> You</span>
            </div>
            <div className="wave">
              {WAVE.map((h, i) => <i key={i} style={{ height: h }} />)}
            </div>
          </div>

          <div className="handoff fade-up s4">
            <span className="ln" /><Icon name="auto_awesome" size={15} color="#7d9b74" /> Handled by AI <span className="ln" />
          </div>

          <div className="outs">
            {OUTPUTS.map((o, i) => (
              <div className={`outc fade-up s${5 + i}`} key={i}>
                <span className="oi"><Icon name={o.icon} size={17} /></span>
                <span className="on">
                  {o.label}
                  {o.grounded && (
                    <span className="src" style={{ marginLeft: 4 }}>
                      <Icon name="link" size={11} />grounded
                    </span>
                  )}
                </span>
                <span className="ai"><Icon name="auto_awesome" size={11} /> AI</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
