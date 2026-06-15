"use client";

import { Icon, Reveal, Stagger, Tile } from "./ui";

const CLIENTS = [
  {
    initials: "MR", name: "Maya R.", meta: "18 sessions · since Jan",
    lines: [
      { icon: "description", text: "Last note — today" },
      { icon: "psychology", text: "42 clinical memories" },
      { icon: "flag", text: "No active risk flags" },
    ],
  },
  {
    initials: "SS", name: "Siddharth S.", meta: "15 sessions · since Feb",
    lines: [
      { icon: "description", text: "Last note — today" },
      { icon: "psychology", text: "31 clinical memories" },
      { icon: "assignment_turned_in", text: "Homework in progress" },
    ],
  },
  {
    initials: "JT", name: "Jenna T.", meta: "7 sessions · since Apr",
    lines: [
      { icon: "description", text: "Brief ready for 14:00" },
      { icon: "psychology", text: "16 clinical memories" },
      { icon: "flag", text: "Follow-up flagged" },
    ],
  },
];

export function CaseloadSection() {
  return (
    <section className="band" id="caseload">
      <div className="wrap">
        <Reveal className="center">
          <div className="eyebrow">Your whole caseload</div>
          <h2 className="h2 serif">One AI that keeps every client straight.</h2>
          <p className="sub">
            Each client carries their own transcripts, notes, memory, and history — maintained for the
            long term. Nothing slips between sessions, however full the day.
          </p>
        </Reveal>

        <Stagger className="cl-grid">
          {CLIENTS.map((c) => (
            <Tile className="card clc" key={c.initials + c.name}>
              <div className="ch">
                <span className="av">{c.initials}</span>
                <div>
                  <div className="nm">{c.name}</div>
                  <div className="meta">{c.meta}</div>
                </div>
              </div>
              {c.lines.map((l, i) => (
                <div className="ln" key={i}><Icon name={l.icon} size={16} /> {l.text}</div>
              ))}
            </Tile>
          ))}
        </Stagger>
      </div>
    </section>
  );
}
