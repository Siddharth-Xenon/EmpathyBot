"use client";

import { Icon, Reveal, Stagger, Tile } from "./ui";

const CARDS = [
  {
    icon: "verified", title: "Grounded generation",
    body: "Structured LLM output where every claim is verified against transcript line IDs. Unverifiable claims are flagged, never silently shown.",
  },
  {
    icon: "graphic_eq", title: "Resilient transcription",
    body: "Async background jobs with a provider abstraction, plus crash-safe browser recording that backs up locally and recovers on reload.",
  },
  {
    icon: "psychology", title: "Longitudinal memory",
    body: "Per-client vector memory and retrieval, so the AI answers from a client's whole history — not just today's session.",
  },
];

const STACK = ["FastAPI", "Python 3.12", "Gemini", "Sarvam · diarized STT", "mem0", "MongoDB", "Next.js 15", "Google Cloud"];

export function HoodSection() {
  return (
    <section className="band" id="hood">
      <div className="wrap">
        <Reveal className="hood">
          <div className="center" style={{ maxWidth: 620 }}>
            <div className="eyebrow">Under the hood</div>
            <h2 className="h2 serif">Engineered for clinical trust.</h2>
            <p className="sub">Not a wrapper around a chatbot — a grounded pipeline built so its output can be checked.</p>
          </div>
          <Stagger className="hood-cards">
            {CARDS.map((c) => (
              <Tile className="hcard" key={c.title}>
                <div className="hi"><Icon name={c.icon} size={22} /></div>
                <h4>{c.title}</h4>
                <p>{c.body}</p>
              </Tile>
            ))}
          </Stagger>
          <div className="stackrow">
            {STACK.map((s) => <span className="chip" key={s}>{s}</span>)}
          </div>
        </Reveal>
      </div>
    </section>
  );
}
