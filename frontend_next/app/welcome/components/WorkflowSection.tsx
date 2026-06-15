"use client";

import { Icon, Reveal, Stagger, Tile, fadeUp, tileIn } from "./ui";

export function WorkflowSection() {
  return (
    <section className="band tint" id="workflow">
      <div className="wrap">
        <Reveal className="center">
          <div className="eyebrow">How it works</div>
          <h2 className="h2 serif">What the AI does with one recording.</h2>
          <p className="sub">The same calm loop for every client on your schedule.</p>
        </Reveal>

        <div className="flow">
          {/* 01 — Before */}
          <Stagger className="act" amount={0.3}>
            <Tile className="acopy" variants={fadeUp}>
              <div className="bignum">01</div>
              <div className="steplabel">Before the session</div>
              <h3 className="serif">It briefs you before you walk in.</h3>
              <p>
                Open the client and the AI hands you a thirty-second brief — last session, pending
                homework, the threads you&apos;re working, and any risk flags. No scrolling back
                through old notes to remember where you were.
              </p>
            </Tile>
            <Tile className="card acard" variants={tileIn}>
              <div className="ahead">
                <div className="at"><Icon name="contact_page" size={19} color="#8a8580" /> Pre-session brief</div>
                <span className="ai"><Icon name="auto_awesome" size={11} /> AI-written</span>
              </div>
              <div className="kv">
                <div className="k"><div className="kl">Last session</div><div className="kvv">4 days ago · stable</div></div>
                <div className="k"><div className="kl">Pending homework</div><div className="kvv">Sleep diary (set Jun 6)</div></div>
              </div>
              <div className="eyebrow" style={{ marginBottom: 10 }}>Active threads</div>
              <div className="threadchips" style={{ marginBottom: 16 }}>
                <span className="pill blue">Sleep &amp; anxiety</span>
                <span className="pill blue">Relocation stress</span>
                <span className="pill blue">Work boundaries</span>
              </div>
              <div className="riskrow">
                <Icon name="shield" size={17} color="#7d9b74" /> No active risk flags · 1 follow-up to revisit
              </div>
            </Tile>
          </Stagger>

          {/* 02 — After */}
          <Stagger className="act flip" amount={0.3}>
            <Tile className="acopy" variants={fadeUp}>
              <div className="bignum">02</div>
              <div className="steplabel">After the session</div>
              <h3 className="serif">It writes the notes you&apos;d write.</h3>
              <p>
                The moment you stop recording, the AI drafts your SOAP note <em>and</em> a CBT case
                conceptualization straight from the transcript — every clinical line linked to what was
                actually said. Review, adjust, sign off in a couple of minutes.
              </p>
            </Tile>
            <Tile className="card acard" variants={tileIn}>
              <div className="ahead">
                <div className="at"><Icon name="description" size={19} color="#8a8580" /> Session output</div>
                <span className="ai"><Icon name="auto_awesome" size={11} /> AI-written</span>
              </div>
              <div className="tabs">
                <span className="tab">SOAP note</span>
                <span className="tab on">Case conceptualization</span>
              </div>
              <div className="frow2"><span className="fl">Presenting</span><span className="ft">Sleep disruption and rising anxiety ahead of a visa decision. <span className="src"><Icon name="link" size={12} />2</span></span></div>
              <div className="frow2"><span className="fl">Precipitating</span><span className="ft">Pending relocation; uncertainty over timelines. <span className="src"><Icon name="link" size={12} />1</span></span></div>
              <div className="frow2"><span className="fl">Perpetuating</span><span className="ft">Avoidance of planning + poor sleep reinforce the worry cycle. <span className="src"><Icon name="link" size={12} />3</span></span></div>
              <div className="frow2"><span className="fl">Protective</span><span className="ft">Strong therapeutic alliance; responsive to behavioural strategies.</span></div>
            </Tile>
          </Stagger>

          {/* 03 — Over time */}
          <Stagger className="act" amount={0.3}>
            <Tile className="acopy" variants={fadeUp}>
              <div className="bignum">03</div>
              <div className="steplabel">Over time</div>
              <h3 className="serif">It remembers every client for you.</h3>
              <p>
                Every session&apos;s notes become clinical memory. Ask the AI anything in plain language —
                “What homework did I set last month?” — and it answers from the full history, with sources.
                Continuity across an entire course of care, not just today.
              </p>
            </Tile>
            <Tile className="card acard" variants={tileIn}>
              <div className="ahead">
                <div className="at"><Icon name="psychology" size={19} color="#8a8580" /> Clinical memory</div>
                <span className="tag">15 sessions</span>
              </div>
              <div className="mem">
                <div className="mi"><Icon name="bedtime" size={16} /></div>
                <div className="mt">Sleep averaging 4–5 hrs; improves with wind-down routine. <span className="pill sand" style={{ fontSize: 9, padding: "2px 7px", marginLeft: 4 }}>Health</span></div>
              </div>
              <div className="mem">
                <div className="mi"><Icon name="assignment_turned_in" size={16} /></div>
                <div className="mt">Homework: sleep diary (Jun 6) and a 10-min wind-down. <span className="pill blue" style={{ fontSize: 9, padding: "2px 7px", marginLeft: 4 }}>Plan</span></div>
              </div>
              <div className="ask">
                <div className="askq"><Icon name="search" size={16} color="#9a948c" /> What homework did I set last month?</div>
                <p className="aska">On June 6 you set a nightly sleep diary and a ten-minute wind-down routine. He&apos;s kept the diary for nine of the last fourteen nights.</p>
                <span className="src">Jun 6</span> <span className="src">May 30</span>
              </div>
            </Tile>
          </Stagger>
        </div>
      </div>
    </section>
  );
}
