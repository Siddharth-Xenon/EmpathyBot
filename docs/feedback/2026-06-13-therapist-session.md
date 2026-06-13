# Therapist Session Feedback — 2026-06-13

> **Status: Captured, not yet actioned.** Raw feedback log from a user-testing
> session with a practicing psychologist. Each item is tagged with the relevant
> PRD for follow-up. Two items are marked _(confirm)_ where the exact failure
> still needs to be verified with the therapist.

## Session details

| Field | Value |
|-------|-------|
| Feedback date | 2026-06-13 |
| Source | User-testing / feedback session with a practicing psychologist (app user) |
| Collected by | Siddharth |
| Features reviewed | Documentation generation (SOAP), Session brief, Clinical Memory |
| Referenced therapy session | Client **"Siddharth"** (test client), **first session**; SOAP generated post-session |
| Session ID / transcript ID | _not captured — backfill if needed_ |

### Clinical scenario referenced (context for items 4 and 7)

The client had recently been **laid off** from his previous job. On **day one at
his new company**, the manager said they "might look for someone else if he
doesn't cooperate," which **re-triggered the same fear** of job loss / rejection.
During the session the therapist **offered grounding exercises**, which the client
**declined / deferred** (he was in a hurry; agreed to maybe try next time).

---

## A. Documentation generation (SOAP) — content quality

→ Relevant PRD: [`docs/prd/prd-2-documentation-generation.md`](../prd/prd-2-documentation-generation.md)
(item 7 also relates to [`docs/prd/prd-5-pre-session-brief.md`](../prd/prd-5-pre-session-brief.md))

1. **Intervention outcomes not captured.** The SOAP recorded that the therapist
   *offered* grounding exercises but omitted that the client *rejected / deferred*
   them. The note must capture the client's **response** to an intervention, not
   just that it was offered.

2. **Assessments: suggest codes, don't assign them.** The Assessment section is
   generated as free-form "story text." It should reference standard clinical
   assessment protocols, but the AI must **suggest** assessment codes (e.g.
   "Suggested assessment codes: …") rather than authoritatively assign/insert them.
   Assigning a code is the therapist's clinical decision — the AI proposes, the
   therapist confirms.

3. **AI-generated disclaimer required.** Every generated note must carry a clear
   disclaimer that it is an AI-generated summary and the therapist is **required
   to review it** before use. Review is mandatory, not optional.

4. **Objective must connect related scenarios to their shared root.** The Objective
   reported events in isolation and failed to link the two interconnected episodes
   (the past layoff and the new manager's "we might look for someone else" comment)
   that stem from one core issue — fear of job loss / rejection. The note should
   explicitly draw that through-line rather than narrating each episode separately.

5. **SOAP depth vs. therapist preference.** Disagreement between the depth (level
   of detail) of the generated SOAP and what the therapist wants. Verbosity /
   granularity should be calibrated to — ideally configurable per — the therapist's
   preference rather than a fixed default. _(Direction not yet captured — too
   verbose vs. too sparse; confirm preferred depth when actioning.)_

6. **Track pending homework.** Surface / track "Pending Homework" — between-session
   assignments or interventions that were given or deferred but not yet completed,
   carried forward to the next session. Directly relates to item 1 (the deferred
   grounding exercises). Placement TBD — dedicated section vs. separate tracked list.

7. **Session brief is incorrect.** The AI-generated session brief (short summary /
   thread label) mischaracterized the session — it read *"Coping with recent job
   loss and financial concerns."* Likely wrong because the client already has a new
   job; the real theme is the recurring fear of being replaced / rejected that
   resurfaced there (see item 4), so "job loss / financial concerns" is a surface
   misread. The brief should capture the actual clinical through-line. _(Confirm
   the precise correction with the therapist.)_

## B. Documentation generation — UI bug

8. **Note text truncated.** In the note / SOAP view the full sentence is not
   visible — text is cut off / truncated (likely overflow clipping or a
   fixed-height / `overflow:hidden` container). The therapist can't read the
   complete sentence. Frontend display fix; component not yet identified.

## C. Clinical Memory feature

→ Relevant PRD: [`docs/prd/prd-6-client-memory-ui.md`](../prd/prd-6-client-memory-ui.md)

9. **Ask-doubts UX mismatch.** Therapists use the Clinical Memory interface to
   *ask their doubts* — they type questions about the client into it expecting
   answers — but it's built for browse / search / edit, not Q&A / chat. The user
   wants their question answered; the feature searches and returns memories. Likely
   fix: a clearer affordance, or route doubts to the client-chat agent. _(Confirm
   exact failure with the therapist — could also be the system misclassifying a
   question as a stored memory, or confusion with the separate chat agent.)_

10. **Low-match search results shown.** Clinical Memory search surfaces low-match
    results even when they're not relevant — irrelevant memories appear as if they
    matched, which confuses the therapist. Fix direction: gate results on a minimum
    similarity / relevance score (filter out, or show a confidence indicator for
    weak matches) so low-confidence hits aren't presented as solid answers.

---

## Cross-cutting theme

On the **content** side, the AI reads the session at the **surface** (events,
labels) instead of the **clinical through-line** (root issue, client responses,
continuity across sessions). Items 1, 4, 6, and 7 are all facets of this.

A consistent **guardrail** also runs through the feedback: **the AI proposes, the
therapist confirms** — applies to assessment codes (item 2) and the mandatory
AI-generated disclaimer + review (item 3).
