# EmpathySpace — UI/UX Fix Plan

Grounded in the actual `frontend_next/` code (Next.js 15 + Tailwind v4). Derived from the 23-screen laptop review in [`ui-review-screenshots/`](ui-review-screenshots/) and the Lighthouse audit (Accessibility 94, Best Practices 100, SEO 100).

Effort key: **S** ≈ <1h · **M** ≈ a few hours · **L** ≈ half-day+.

---

## 0. Three cross-cutting refactors (do these first — each fixes many findings at once)

These are not features; they're the leverage points. Almost every issue below collapses into one of them.

### A. Extract a shared `<AppHeader>` — **M**
The header (logo + nav + bell + avatar) is **copy-pasted** in three places:
- `app/page.tsx:103-125`
- `app/session/page.tsx:632-665` (`Header()`)
- `app/clients/[id]/page.tsx` (its own back/nav bar)

Create `app/components/layout/AppHeader.tsx` and use it everywhere. This single move makes the dead-nav fix, bell fix, account-menu, and active-state highlighting consistent instead of 3× divergent.

### B. Extract a shared `<Modal>` primitive — **M**
Four hand-rolled modals with identical markup and the **same three bugs** (no Escape, no focus trap, weak scrim):
- New Patient — `app/page.tsx:277-298`
- New Session (home) — `app/page.tsx:300-322`
- New Session (profile) — `app/clients/[id]/page.tsx:502-525`
- Edit Profile — `app/clients/[id]/page.tsx:528-549`

Create `app/components/ui/Modal.tsx` handling: `Escape` to close, focus trap + restore, scrim, `role="dialog"` + `aria-modal`, body-scroll lock. Fixing it once fixes all four.

### C. Add an accessible "muted text" token + sweep — **M**
`globals.css` defines stone-50/100/200/300/**500**/700/800 but **skips 400** — yet `text-stone-400` (#a6a09b, ~2.5:1) is used **97×** as the secondary-text color, which is what Lighthouse flagged. Add a semantic token that passes AA and sweep text usages:
```css
/* globals.css @theme */
--color-text-muted: #6b6661;   /* ~4.6:1 on #fdfcfb — AA */
```
Then replace `text-stone-400` → `text-stone-500`/`text-text-muted` **only where it's text** (nav, labels, captions, tabs, pagination, empty states). Leave decorative icon/dot/border uses (e.g. the notification dot, input icons) as-is.

---

## Phase 0 — Blockers (things that are simply broken)

### 0.1 Dead top-nav + black 404 — **M** · refactor A
- `app/page.tsx:111-116`: `Patients`, `Schedule`, `Settings` are `<a href="#">`; `/schedule` and `/settings` 404 to the **default black Next.js page** (screens 11–12).
- Fix in `AppHeader`: make items real `next/link` routes. For pages that don't exist yet, **don't ship a dead link** — either (a) render them disabled with a "Coming soon" tooltip, or (b) build stub pages. Highlight the active route via `usePathname()`.
- Add `app/not-found.tsx` — branded cream 404 with the logo + "Back to dashboard" link, so a mistyped URL never dumps users on the black screen.

### 0.2 Audio player shows `0:00 / Infinity:NaN` — **S**
`app/session/page.tsx:89-93` — `fmtTime()` doesn't guard non-finite values; streamed/webm recordings report `duration === Infinity` until forced.
```ts
function fmtTime(s: number) {
  if (!Number.isFinite(s) || s < 0) return "0:00";
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
}
```
And force duration resolution in `onLoadedMetadata` (session/page.tsx:471):
```ts
onLoadedMetadata={(e) => {
  const el = e.currentTarget;
  if (el.duration === Infinity) {            // webm/streamed blob
    el.currentTime = 1e101;
    el.addEventListener("timeupdate", function once() {
      el.removeEventListener("timeupdate", once);
      el.currentTime = 0; setDuration(el.duration);
    });
  } else setDuration(el.duration);
}}
```

### 0.3 Escape doesn't close modals — **S** (free once refactor B lands)
Confirmed: no keydown handler anywhere (screen 05). The shared `<Modal>` adds `Escape` + focus trap. Until B lands, a 5-line `useEffect` keydown listener per modal is the interim fix.

### 0.4 Notification bell does nothing; no account menu / logout — **M** · refactor A
- Bell `app/page.tsx:119-122` is a `<button>` with no `onClick`. Either wire a real notifications popover or remove it (don't ship a button that does nothing).
- Avatar `app/page.tsx:123` is a static `<div>` (not focusable, no menu). For a multi-tenant PHI app, add an account dropdown with **Sign out** (and Settings, once built). Make it a real `<button>` with `aria-haspopup`.

---

## Phase 1 — Accessibility & legibility

### 1.1 Contrast sweep — **M** · refactor C
Apply token from C across the flagged surfaces: nav links, `Total/Active Patients` labels (`page.tsx:158,174`), filter tabs (`page.tsx:191`), pagination (`page.tsx:266`), card captions, empty-state text, profile labels. Target ≥4.5:1. Re-run Lighthouse to confirm `color-contrast` passes.

### 1.2 Real form labels on the intake form — **M**
`app/components/clients/ClientForm.tsx`: section `<label>`s are headers, not tied to inputs; every field is **placeholder-only** (screens 03/04). When a field is filled the label vanishes — bad for review/edit and screen readers.
- Add a visible `<label htmlFor>` above each input (keep placeholders as examples/hints).
- Mark required fields with a `*` (currently only the "Required Details" section header implies it).
- Add `type="email"` / `type="tel"` and `autocomplete` on the relevant fields.

### 1.3 Heading order — **S**
`page.tsx`: `h1` "Patient Directory" (134) is followed by `h3` stat numbers (159, 175) — skips `h2`; the logo is also an `h2`. Make the logo a non-heading (`<span>`), and the stat numbers `<p>`/`<div>` (they're data, not headings) or `h2`. Same audit on profile/session pages.

### 1.4 Strengthen modal scrim — **S** · refactor B
`globals.css:56-59` `.glass-backdrop` = `rgba(255,255,255,0.4)+blur(12px)` — too weak to isolate the dialog (screens 03/15). Darken while keeping the calm feel:
```css
.glass-backdrop { background-color: rgba(28,25,23,0.32); backdrop-filter: blur(6px); }
```

---

## Phase 2 — Layout (reclaim the laptop canvas)

### 2.1 Fix the empty right-third of the stats row — **M**
`page.tsx:154` is `grid-cols-1 md:grid-cols-3` but holds **only two cards** → the third column is always empty (screens 01/02). Options (pick one):
- **Best:** add a 3rd *actionable* KPI a therapist actually wants — "Sessions this week" or "Notes pending review" — filling the grid and adding value.
- Or convert to a compact full-width 4-up stat strip and reclaim the vertical space those tall `p-8` cards eat.
- The two current cards are near-duplicates (Total 5 / Active 5); differentiate or merge.

### 2.2 Contextual empty states — **S**
`page.tsx:202-203` shows "No patients match your search" even when filtering the **Inactive** tab with no search (screen 13). Make it aware of `activeFilter` + `searchQuery`, add an icon and a CTA:
```tsx
// e.g. inactive → "No inactive patients." + nothing;
// search → "No patients match \"{query}\"." + "Clear search";
// empty dir → "No patients yet." + "Add your first patient" button
```
Center an illustration/icon, not just gray text.

### 2.3 Widen the long intake modal on desktop — **M**
New Patient is `max-w-xl` with internal scroll in an 85svh box → only ~2 of 5 sections visible on a laptop (screens 03/04b/04c). Given the empty horizontal space, bump to `max-w-3xl` and lay the form out in 2 columns at `md:` so it breathes. (Flows naturally from refactor B if `<Modal>` takes a `size` prop.)

---

## Phase 3 — Consistency & polish

### 3.1 Settle the accent system — **S/M**
Three accent stories on one product: primary buttons are **navy** (`bg-stone-800`), the intake Save is **sage**, the New-Session radios use **sage/blue** (`SessionForm.tsx:165-174`), and `globals.css` even defines an unused **teal** `--color-primary:#0f766e`. Pick one primary + one semantic-success and apply consistently. Document it in `globals.css`.

### 3.2 De-duplicate the Therapist Notes save affordance — **S**
`session/page.tsx:1036-1081` has a **Save button** + `onBlur` autosave + "Auto-saves when you click away." Keep autosave; demote the button to a passive status chip ("Saved ✓ / Saving…"), or keep the button and drop the contradictory helper line.

### 3.3 Patient-card avatar placement — **S**
Monogram sits top-**right**, detached from the name (top-left) — screens 02. Move it beside the name for a normal scan pattern.

### 3.4 Hide the model name from clinicians — **S**
"Generated by gemini-2.5-flash" (`session/page.tsx` documentation footer, screen 10c). Replace with a plain "AI-generated — review before clinical use" (keep the model id in a tooltip/`title` if you want traceability).

---

## Recommended execution order

1. **Refactor B (`<Modal>`)** → unblocks 0.3 + 1.4 + 2.3 together.
2. **Refactor A (`<AppHeader>`)** → unblocks 0.1 + 0.4.
3. **0.2 audio fix** (isolated, quick win).
4. **Refactor C + 1.1 contrast**, then **1.2 labels**, **1.3 headings** → Lighthouse a11y to ~100.
5. **Phase 2 layout** (2.1 → 2.2 → 2.3).
6. **Phase 3 polish.**

Each step is independently shippable and verifiable (build → click the affected screen → re-screenshot), matching the repo's incremental workflow.

## Quick-win subset (½ day, highest visible ROI)
0.2 audio · 0.3 Escape · 1.1 contrast sweep · 1.4 scrim · 2.2 empty states · 3.4 model name.
