# PRD 7: UI Scaling & Responsiveness for Laptops

## Problem Statement
The current EmpathySpace UI looks aesthetic and well-proportioned on large monitors (e.g., 27" 1440p or 4K screens) but feels cramped and awkward on standard laptop screens (e.g., 1080p or 1366x768 with ~700-800px of usable vertical height). 

The root cause across the `frontend_next` application is the overuse of **large, fixed values** (like `p-10`, `min-h-[600px]`, `h-[calc(100vh-220px)]`, and `mb-16`) instead of fluid, responsive values. On a laptop screen:
1. Generous padding and margins consume too much vertical space, pushing critical content (like the transcript or session notes) below the fold.
2. Hardcoded specific layouts (e.g., `calc(100vh-220px)`) fail to account for smaller viewports, leading to double-scrollbars or cut-off content.
3. Modals and cards use large base paddings (`p-8`, `p-10`) which occupy excessive real estate on 13" to 15" devices.

## Target Audience
**Primary:** Therapists working on a 13", 14", or 15" laptop standard resolution (the most common hardware setup for typical private practices and clinic environments).

---

## User Stories

**Story 1 — Optimized Vertical Space (P0)**
> As a therapist working on a 13" laptop, I want to see more of the transcript and documentation at first glance, so that I don't have to scroll constantly past whitespace and oversized headers to do my actual clinical work.

**Story 2 — Functional Workspace Bounds (P0)**
> As a therapist, I want the session workspace (the Left Panel + Right Tabs) to perfectly fit my screen height without causing a "double scrollbar" effect on the overall page, so that scrolling inside the transcript or notes feels native and constrained.

**Story 3 — Scaled-Down Modals (P1)**
> As a therapist, when I open the "New Session" or "Edit Patient" modal on my laptop, I want it to neatly fit within my screen without cutting off the "Save" button at the bottom.

**Story 4 — Fluid Dashboard Density (P1)**
> As a therapist, when I view the dashboard directory on my laptop, I want the patient cards and metrics to be slightly more compact, so I can see more patients in my list without sacrificing the clean design language.

---

## Proposed UI/UX Adjustments

We need to shift from static "large-screen" declarations to **Tailwind Responsive Breakpoints** (e.g., from `p-10 py-12` to `p-6 py-8 md:p-8 lg:p-10 py-12`).

### 1. The Global Header
- **Current:** `px-10 py-6` (Very tall).
- **Target:** `px-6 py-4 md:px-10 md:py-6`.
- **Why:** Reclaim ~20-30px of vertical space immediately.

### 2. Main Container Padding & Gaps
- **Current (Dashboard):** `px-10 py-12`, `gap-8`, `mb-16`.
- **Target:** `px-4 py-8 md:px-10 md:py-12`, `gap-6 md:gap-8`, `mb-8 md:mb-16`.
- **Feature Area:** Scale down the massive `min-h-[600px]` placeholders to `min-h-[400px] lg:min-h-[600px]`.

### 3. Session Workspace Refactoring (Critical)
The `/session/page.tsx` splits into a left panel (Insights/Features) and a right panel (Transcript/Notes).
- **Current Logic:** Right column assumes exactly `h-[calc(100vh-220px)] min-h-[500px]`. If the header and padding wraps or takes less/more than 220px, it causes container overflow or internal squishing on laptops.
- **Target Logic:**
  - Instead of brittle `calc()` math, wrap the main workspace grid in a fluid container: `h-[calc(100svh-4rem)]` (accounting for the header dynamically).
  - Use `h-full flex flex-col` for the inner panels so they naturally fill the remaining height and `overflow-y-auto` only their inner contents.
  - Reduce padding inside the right pane tabs (from `px-8 pt-6` to `px-6 pt-4 lg:px-8 lg:pt-6`).

### 4. Client Profile Page (`/clients/[id]`)
- **Current:** Left profile card uses `sticky top-[100px]`.
- **Target:** Add `max-h-[calc(100vh-120px)] overflow-y-auto` to the sticky container so if the user has a small laptop screen, the bottom of the profile card is not hidden beneath the fold forever.
- **Card Padding:** Reduce `p-8` to `p-5 md:p-8` on both the left profile card and the right "Session History" container.

### 5. Modals (Dialogs)
- **Current:** Built with static `p-8 pb-4` top bars.
- **Target:** Responsive paddings (`p-6 pb-4 sm:p-8`). Ensure the internal modal body always has `overflow-y-auto` and the wrapper respects `max-h-[85svh]` so the bottom action buttons (Save/Cancel) are always pinned and visible regardless of laptop resolution.

---

## Acceptance Criteria

- [ ] Given a therapist loads the Dashboard on a 1366x768 (or scaled 1080p laptop) display, when they view the UI, then all margins, gaps, and paddings feel proportional to the screen and don't force excessive scrolling.
- [ ] Given a therapist opens the Session Workspace (`/session?id=...`), when they look at the transcript tab, then the transcript wrapper perfectly takes up the remaining vertical height of the window without forcing the whole browser window to show a vertical scrollbar (No double-scrolling).
- [ ] Given a therapist opens the "Edit Patient" modal on a small screen, when the content is tall, then the content scrolls *inside* the modal, and the "Cancel / Save" buttons remain firmly sticky at the bottom.
- [ ] Given the application is loaded on a large 27" 1440p monitor, when viewed, then the expansive whitespace and aesthetic padding (`lg:p-10`, `lg:min-h-[600px]`) are preserved so it doesn't look overly narrow.

---

## Affected Files

| File | Change Required |
|------|-----------------|
| `frontend_next/app/page.tsx` | Scale down global dashboard container paddings, gaps, and `mb-16` spacing using breakpoint prefixes (e.g., `md:gap-8 gap-4`). |
| `frontend_next/app/session/page.tsx` | Redefine `h-[calc(...)]` math into fluid flex containers using `svh`. Reduce header `py-6` to `py-4 md:py-6`. Compact action row paddings. |
| `frontend_next/app/clients/[id]/page.tsx` | Make sticky left-rail scrollable internally (`max-h-[calc(100vh-100px)] overflow-y-auto`). Reduce card padding on mobile/laptop. |
| `frontend_next/app/components/clients/ClientForm.tsx` | Ensure form wrapper is purely scrolling, leaving the action footer sticky. Adjust padding. |
| `frontend_next/app/components/clients/SessionForm.tsx` | Same fluid behavior for modal body scrolling and padding adjustments. |

---

## Risk Summary

**Very low risk.** 
This is purely a CSS/Tailwind utilities update with no impact on backend APIs, state management, or business logic. The only risk is breaking the aesthetic on large monitors, which is mitigated by retaining the existing large `padding/margin` values using the `lg:` modifier. 

Estimated effort: **1 day** for a frontend engineer to perform a sweeping audit and breakpoint application across all main layout files.
