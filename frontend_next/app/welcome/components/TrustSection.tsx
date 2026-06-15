"use client";

import { Icon, Reveal } from "./ui";

export function TrustSection() {
  return (
    <section className="band tint" id="trust">
      <div className="wrap ground-grid">
        <Reveal>
          <div className="eyebrow">Grounded, not guessed</div>
          <h2 className="h2 serif">The one thing a chatbot can&apos;t give you.</h2>
          <p className="sub" style={{ maxWidth: 440 }}>
            A note you can&apos;t trust is a note you have to rewrite. So every sentence the AI produces —
            in the brief, the SOAP note, the conceptualization — links back to the transcript. Hover to
            read the exact quote. If a claim can&apos;t be traced to what your client said, it&apos;s
            flagged, not shown.
          </p>
        </Reveal>

        <Reveal>
          <div className="card" style={{ padding: "26px 28px" }}>
            <div className="ahead" style={{ marginBottom: 14 }}>
              <div className="eyebrow">Assessment</div>
              <span className="ai"><Icon name="auto_awesome" size={11} /> AI-written</span>
            </div>
            <div className="gpop">
              <p className="gtext">
                Client is developing insight into the link between sleep and anxiety, and is receptive to
                behavioural strategies.{" "}
                <span className="src" style={{ background: "#e6efe1", color: "#4b6b46" }}>
                  <Icon name="link" size={13} />2 sources
                </span>
              </p>
              <div className="card q">
                <div className="tag" style={{ marginBottom: 9 }}>Transcript · client · 0:34</div>
                <p>“I haven&apos;t really been sleeping… maybe four hours a night, if that.”</p>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
