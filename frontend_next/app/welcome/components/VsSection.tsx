"use client";

import { Icon, Reveal } from "./ui";

const THEM = [
  "Starts from zero — you re-explain the client every time",
  "Never hears the session — you type up what you remember",
  "Hands back chat to copy-paste into your notes",
  "Invents details with nothing to check them against",
];

const US = [
  "Remembers every client across every session",
  "Hears the session and transcribes it for you",
  "Produces real clinical documents — SOAP, conceptualization",
  "Grounds every line in the transcript, or flags it",
];

export function VsSection() {
  return (
    <section className="band" id="vs">
      <div className="wrap">
        <Reveal className="center">
          <div className="eyebrow">Why not just ChatGPT?</div>
          <h2 className="h2 serif">Built for therapy, not borrowed from a chatbot.</h2>
          <p className="sub">
            A general assistant can help you word a note. It can&apos;t sit in on the session,
            remember your client, or stand behind what it wrote.
          </p>
        </Reveal>

        <div className="vs">
          <Reveal className="vscard them">
            <div className="vh"><Icon name="chat_bubble" size={20} color="#a8a29e" /> A general chatbot</div>
            {THEM.map((t, i) => (
              <div className="vline" key={i}>
                <Icon name="remove" size={18} className="vi" /> {t}
              </div>
            ))}
          </Reveal>

          <Reveal className="vscard us">
            <div className="vh"><Icon name="spa" size={20} color="#7d9b74" /> EmpathySpace</div>
            {US.map((t, i) => (
              <div className="vline" key={i}>
                <Icon name="check" size={18} className="vi" /> {t}
              </div>
            ))}
          </Reveal>
        </div>
      </div>
    </section>
  );
}
