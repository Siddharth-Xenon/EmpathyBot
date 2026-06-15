"use client";

import { Icon, Reveal, Stagger, Tile } from "./ui";

const AI_TASKS = [
  { icon: "contact_page", title: "Briefs you", sub: "before each session" },
  { icon: "graphic_eq", title: "Transcribes", sub: "diarized, speaker by speaker" },
  { icon: "description", title: "Writes the SOAP note", sub: "in your template" },
  { icon: "account_tree", title: "Builds the case conceptualization", sub: "from the session" },
  { icon: "psychology", title: "Remembers the client", sub: "across every session" },
  { icon: "forum", title: "Answers your questions", sub: "grounded in the history" },
];

export function DivisionSection() {
  return (
    <section className="band tint" id="split">
      <div className="wrap">
        <Reveal className="center">
          <div className="eyebrow">The division of labour</div>
          <h2 className="h2 serif">The only step that&apos;s yours is record.</h2>
          <p className="sub">Everything a session used to cost you in admin, the AI now does — start to finish.</p>
        </Reveal>

        <div className="split">
          <Reveal className="youcol">
            <div className="col-label" style={{ color: "#c08a4a" }}>You</div>
            <div className="you-card">
              <div className="bigic"><Icon name="mic" size={30} /></div>
              <h4 className="serif">Record the session</h4>
              <p>Online or in the room. Then be fully present — that&apos;s it.</p>
            </div>
          </Reveal>

          <div>
            <div className="col-label" style={{ color: "#7d9b74" }}>EmpathySpace AI</div>
            <Stagger className="ai-grid">
              {AI_TASKS.map((t, i) => (
                <Tile className="ai-item" key={i}>
                  <div className="aii"><Icon name={t.icon} size={18} /></div>
                  <h5>{t.title}</h5>
                  <span>{t.sub}</span>
                </Tile>
              ))}
            </Stagger>
          </div>
        </div>
      </div>
    </section>
  );
}
