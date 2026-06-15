"use client";

import { useState, type FormEvent } from "react";
import { Icon, Reveal } from "./ui";

export function WaitlistSection() {
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // TODO: wire to a real waitlist endpoint / email provider.
    // For now we optimistically confirm so the flow is complete.
    if (!email.trim()) return;
    setSubmitted(true);
  }

  return (
    <section className="band" id="waitlist">
      <Reveal className="wrap wait">
        <div className="eyebrow">Early access</div>
        <h2 className="h2 serif">Trade the ChatGPT tab for an AI that was built for this.</h2>
        <p className="sub" style={{ maxWidth: 520, margin: "0 auto" }}>
          We&apos;re onboarding a small group of practising psychologists. Leave your email and we&apos;ll
          reach out as places open.
        </p>

        {submitted ? (
          <div className="wok">
            <Icon name="check_circle" size={22} /> You&apos;re on the list — we&apos;ll be in touch.
          </div>
        ) : (
          <form className="wform" onSubmit={handleSubmit}>
            <input
              type="email"
              required
              placeholder="you@practice.com"
              aria-label="Email address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <button className="btn-dark" type="submit">Request access</button>
          </form>
        )}

        <p className="wnote">Built with practising clinicians. A documentation assistant for licensed professionals.</p>
      </Reveal>
    </section>
  );
}
