# Frontend Design Brief: Therapist Interaction Tool

## 1. Executive Summary & Vision
This document outlines the UI/UX expectations for the frontend of the Empathy tool, intended for handoff to our external design and development agency.

**Core Objective:** Create a digital environment where a **therapist** can open the tool and immediately feel **calm, in control, and guided**. The interface must *never* feel overwhelming, cluttered, or frantic. The entire UI should act as a quiet, supportive assistant rather than a demanding dashboard.

> **Design Philosophy:** "Restraint is luxury." Every pixel must serve a purpose. We favor high-signal, low-noise interfaces.

---

## 2. Target Audience & Emotional Design
- **Primary User:** Therapists and mental health professionals.
- **Cognitive Load:** These users often experience high cognitive and emotional loads during their work. The tool must reduce this burden, not add to it.
- **Emotional Target (Visceral Level):** Calm, grounded, focused, and professional. 

---

## 3. Visual Identity & Aesthetics

### 3.1 Color Palette
**Directive:** Use strictly **pastel shades** and soft neutrals. 
- **Primary Base:** Soft, warm off-whites or very light gray/beige (avoid stark, clinical, pure `#FFFFFF` as it can cause eye strain).
- **Accents:** Soft pastel blues, sage greens, or muted lavenders. These colors naturally evoke calmness, trust, and growth.
- **Avoid:** Aggressive reds, neon colors, high-contrast dark modes with glowing elements, or anything that triggers a sense of urgency or alarm (unless strictly necessary for critical system errors). 

### 3.2 Typography
- **Fonts:** Choose clean, modern, and highly legible sans-serif typefaces (e.g., Inter, Figtree, Nunito, or similar). 
- **Hierarchy:** Clear distinction between headers and body text using weight and size, rather than multiple different font families.
- **Readability:** Generous line-height (1.5 - 1.6 for body) and limited line lengths (60-75 characters) to make reading effortless.

### 3.3 Layout & Spacing
- **Whitespace:** Maximize whitespace. Use generous padding and margins to let the content "breathe".
- **Density:** Favor sparse, well-organized layouts over dense, data-heavy dashboards.
- **Geometry:** Soft, rounded corners on cards and inputs (e.g., `8px` or `12px` border-radius) to create a friendly, approachable feel. Avoid harsh, sharp, brutalist edges.

---

## 4. Key UX Psychology Principles to Implement

### 4.1 Hick's Law (Minimize Choices)
- Avoid presenting the therapist with massive menus or complex navigation.
- Use **progressive disclosure**: only show information and actions that are immediately relevant to the current task.
- Default to guided, step-by-step flows for data entry or complex tasks rather than large, monolithic forms.

### 4.2 Miller's Law (Information Chunking)
- Group related information into distinct, bite-sized "chunks." 
- Use subtle visual separators (like gentle background color shifts or very light borders) to distinguish sections of patient data or session notes.

### 4.3 Fitts' Law (Target Accessibility)
- Ensure all interactive elements (buttons, inputs, dropdowns) are sufficiently large and comfortable to click or tap.
- Primary actions (like "Save Session" or "Generate Report") should be naturally placed where the user's eye and cursor naturally rest at the end of a flow.

---

## 5. Interactions & Animation
- **Transitions:** Use smooth, gentle transitions (easing: `ease-in-out` or `ease-out`). Avoid bouncy, frantic, or overly "playful" animations.
- **Feedback:** Provide immediate, subtle feedback on actions (e.g., a gentle fade-in of a "Saved" indicator) without jarring screen flashes or loud modal pop-ups.
- **Stability:** Avoid layout shifts. Elements should load gracefully without jumping around the screen.

---

## 6. Anti-Patterns (What NOT to build)
- ❌ Do not use aggressive "SaaS Dashboard" defaults (e.g., dark sidebars with neon accents).
- ❌ Do not use pure black text on pure white backgrounds; soften the contrast slightly (e.g., `#1F2937` on `#FAFAFA`).
- ❌ Do not hide critical context behind obscure icons; use clear text labels.
- ❌ Do not rely on "glassmorphism" or complex gradient mesh backgrounds that distract from the core content.

## 7. Developer Handoff Notes
- Please ignore any existing frontend code or UI files currently in the repository—they are strictly for internal prototyping and functional testing.
- Focus entirely on building a fresh UI component library based on this brief.
