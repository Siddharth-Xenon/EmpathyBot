"use client";

import { Icon, motion, useReducedMotion, fadeUp, staggerParent, tileIn, scrollToId } from "./ui";

const WAVE = [10, 20, 32, 16, 40, 26, 38, 14, 24, 40, 18, 34, 44, 16, 30, 40, 20, 36, 12, 30, 44, 24, 18, 38, 28, 40, 16, 26];

const OUTPUTS = [
  { icon: "graphic_eq", label: "Diarized transcript" },
  { icon: "description", label: "SOAP note", grounded: true },
  { icon: "account_tree", label: "Case conceptualization" },
  { icon: "psychology", label: "Clinical memory updated" },
];

export function HeroSection() {
  const reduce = useReducedMotion();
  const initial = reduce ? false : "hidden";

  return (
    <section className="hero" id="top">
      <div className="wrap hero-grid">
        <motion.div initial={initial} animate="show" variants={staggerParent}>
          <motion.div className="eyebrow" variants={fadeUp}>The AI built for therapy</motion.div>
          <motion.h1 className="serif head" variants={fadeUp}>
            Record the session.<br />The AI does the rest.
          </motion.h1>
          <motion.p className="lead" variants={fadeUp}>
            EmpathySpace is a clinical AI made for psychologists —{" "}
            <b>not a chatbot you have to prompt and re-explain your client to every time.</b>{" "}
            Press record, and it transcribes the session, writes your SOAP note and case
            conceptualization, and remembers every client. Being present is the only part left to you.
          </motion.p>
          <motion.div className="cta-row" variants={fadeUp}>
            <a href="#waitlist" className="btn-dark" onClick={(e) => scrollToId(e, "waitlist")}>
              Request early access
            </a>
            <a href="#split" className="btn-ghost" onClick={(e) => scrollToId(e, "split")}>
              See what the AI does <Icon name="arrow_downward" size={18} />
            </a>
          </motion.div>
          <motion.div className="microtrust" variants={fadeUp}>
            <Icon name="verified" size={17} color="#7d9b74" /> Grounded in the transcript — it never makes things up.
          </motion.div>
        </motion.div>

        <motion.div className="flow-ai" initial={initial} animate="show" variants={staggerParent}>
          <motion.div className="card rec" variants={tileIn}>
            <div className="rh">
              <div className="rt"><span className="recdot" /> Live session · 34:12</div>
              <span className="youtag"><Icon name="person" size={13} /> You</span>
            </div>
            <div className="wave">
              {WAVE.map((h, i) => <i key={i} style={{ height: h }} />)}
            </div>
          </motion.div>

          <motion.div className="handoff" variants={fadeUp}>
            <span className="ln" /><Icon name="auto_awesome" size={15} color="#7d9b74" /> Handled by AI <span className="ln" />
          </motion.div>

          <motion.div className="outs" variants={staggerParent}>
            {OUTPUTS.map((o, i) => (
              <motion.div className="outc" variants={tileIn} key={i}>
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
              </motion.div>
            ))}
          </motion.div>
        </motion.div>
      </div>
    </section>
  );
}
