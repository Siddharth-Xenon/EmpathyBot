"use client";

import { useEffect, useState } from "react";
import { Icon, scrollToId } from "./ui";

const NAV = [
  { label: "What you do", id: "split" },
  { label: "vs. ChatGPT", id: "vs" },
  { label: "How it works", id: "workflow" },
  { label: "Under the hood", id: "hood" },
];

export function MarketingHeader() {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.pageYOffset > 40);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header className={scrolled ? "mkt-header scrolled" : "mkt-header"}>
      <div className="wrap nav">
        <a
          href="#top"
          className="brand"
          aria-label="EmpathySpace — back to top"
          onClick={(e) => {
            e.preventDefault();
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        >
          <span className="mk"><Icon name="spa" size={21} /></span>
          <span className="wm">EmpathySpace</span>
        </a>
        <nav className="links" aria-label="Primary">
          {NAV.map((n) => (
            <a key={n.id} href={`#${n.id}`} onClick={(e) => scrollToId(e, n.id)}>
              {n.label}
            </a>
          ))}
        </nav>
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <a href="/dashboard" className="btn-ghost" style={{ fontSize: 14 }}>Sign in</a>
          <a
            href="#waitlist"
            className="btn-dark"
            style={{ padding: "11px 20px", fontSize: 14 }}
            onClick={(e) => scrollToId(e, "waitlist")}
          >
            Request access
          </a>
        </div>
      </div>
    </header>
  );
}
