# PRD 4: Client Profile Expansion

## Problem Statement
The current client model captures only contact information — name, phone, email, date of birth. This is a directory entry, not a clinical profile. The consequence is felt across two critical surfaces:

1. **Documentation generation is context-blind.** PRD-2 Story 3 promises *"the documentation generator references the client's diagnosis, treatment modality, and previous session summary"*. Today, `DocumentationFeature.execute()` receives `session_metadata` containing only the session ID and template — no client context at all. Every generated note is generic.

2. **The therapist's mental model isn't represented.** A therapist thinks of a client as *"Priya, 28F, GAD + MDD, on Escitalopram 10mg, doing CBT, referred by Dr. Sharma, SI history — flagged."* The tool thinks of Priya as *"name: Priya, phone: 9876543210"*. This gap means the therapist must hold all clinical context in their head, which is exactly the cognitive load the product exists to reduce.

## Target Audience
**Primary:** Same therapist persona — private practice, in-person, India-based.
**Secondary:** Clinic admin who onboards new clients on behalf of the therapist.

---

## User Stories

**Story 1 — Clinical Context at Intake (P0)**
> As a therapist, I want to record my client's diagnosis codes, treatment modality, and pronouns when I create their profile, so that every AI-generated note is clinically contextual from the first session.

**Story 2 — Risk History Persistence (P0)**
> As a therapist, I want the system to maintain a persistent risk flag on a client's profile (SI/SH/abuse history), so that every future session with this client surfaces a "known risk history" indicator — regardless of whether the current transcript mentions it.

**Story 3 — Emergency Contact (P1)**
> As a therapist, I want to store an emergency contact for each client, so that I have that information readily accessible during a crisis without digging through paper files.

**Story 4 — Referral and Insurance Reference (P2)**
> As a therapist, I want to optionally record the referral source and an insurance/billing reference for a client, so that I can include it in administrative documentation when needed.

**Story 5 — Context-Aware Note Generation (P0)**
> As a therapist, I want the documentation AI to automatically reference the client's diagnosis and treatment modality in the generated note (e.g., "From a CBT perspective..." or "Consistent with the client's GAD presentation..."), so that the output reads like a note I would have written myself.

**Story 6 — Profile Editing (P0)**
> As a therapist, I want to update any field on an existing client's profile at any time, so that the clinical context stays current as treatment evolves (e.g., diagnosis revision, medication change, modality switch).

---

## Proposed New Fields

> [!IMPORTANT]
> All new fields are **optional** to avoid breaking existing client records and to keep intake friction low. The therapist can create a bare-minimum profile (name + phone) and enrich it over time.

| Field | Type | Constraints | Required | Rationale |
|-------|------|-------------|----------|-----------|
| `gender` | `string` | Free-text or enum (`male`, `female`, `non_binary`, `other`) | No | Affects note language and pronouns |
| `pronouns` | `string` | Free-text (e.g., "she/her", "they/them") | No | Clinical courtesy, flows into generated notes |
| `diagnosis` | `list[string]` | Free-text entries (e.g., "F41.1 - GAD", "F33.1 - MDD Recurrent") | No | Core context for AI note generation |
| `treatment_modality` | `string` | Free-text (e.g., "CBT", "DBT", "EMDR", "Psychodynamic") | No | Shapes clinical framing in notes |
| `medications` | `list[object]` | Each: `{name: str, dosage?: str, notes?: str}` | No | Relevant for treatment planning context |
| `risk_flags` | `list[string]` | Enum values: `SI`, `SH`, `abuse_history`, `substance_use` | No | Persistent risk awareness across sessions |
| `emergency_contact` | `object` | `{name: str, phone: str, relationship?: str}` | No | Crisis accessibility |
| `referral_source` | `string` | Free-text (e.g., "Dr. Sharma", "Self-referred") | No | Administrative reference |
| `insurance_reference` | `string` | Free-text (policy number, provider name) | No | Billing/admin shortcut |
| `intake_notes` | `string` | Long-text | No | Free-form clinical notes from first session |

---

## Acceptance Criteria

### Profile Data Model
- [ ] Given the therapist opens the "New Patient" modal, when they fill in the form, then they can optionally provide: pronouns, diagnosis (multi-entry), treatment modality, medications (multi-entry), risk flags, emergency contact, referral source, insurance reference, and intake notes
- [ ] Given an existing client was created before this update (with only name/phone/email/dob), when the therapist opens that client's profile, then all new fields default to empty/null — no migration script is needed, no existing data breaks
- [ ] Given the therapist adds a diagnosis entry, when they type, then they can add multiple entries (UI allows adding/removing entries from a list) — not a single text field

### Risk Flag Visibility
- [ ] Given a client has `risk_flags: ["SI"]` on their profile, when the therapist opens any session for that client, then a persistent, non-dismissable banner reads: "⚠ This client has a documented history of: Suicidal Ideation"
- [ ] Given the risk flag banner is shown, when the therapist finalizes a session note, then the banner is shown on top of the documentation view as well

### Context-Aware Note Generation
- [ ] Given a client has `diagnosis: ["F41.1 - GAD"]` and `treatment_modality: "CBT"`, when documentation is generated for their session, then the LLM prompt includes this context and the generated Assessment section references the treatment framework
- [ ] Given a client has no diagnosis or treatment modality set, when documentation is generated, then the note is generated without clinical framing — no placeholder text like "No diagnosis available" leaks into the note

### Profile Editing
- [ ] Given the therapist navigates to `/clients/{id}`, when they click "Edit Profile", then all fields (including the new ones) are editable in-place or via a modal
- [ ] Given the therapist updates a client's diagnosis, when they save, then `updated_at` timestamp is refreshed and all future note generations use the updated context

### Emergency Contact
- [ ] Given the therapist has stored an emergency contact for a client, when they view the client's profile, then the emergency contact is displayed prominently (not buried in a collapsed section)

---

## Affected Files (Full Stack)

### Backend

| File | Change |
|------|--------|
| `app/models/client.py` | Add new optional fields to `ClientCreate`, `ClientUpdate`, `ClientInDB`, `ClientResponse` |
| `app/repositories/client_repository.py` | Handle new nested objects (medications, emergency_contact) in `create()` and `update()` — ensure proper serialization |
| `app/services/client_service.py` | No logic changes needed — it already uses `model_dump(exclude_unset=True)` |
| `app/api/routes/clients.py` | No changes — endpoints already use the Pydantic models |
| `app/services/session_service.py` | Fetch client profile when running features, inject into `session_metadata` |
| `app/services/ai_features/documentation_feature.py` | Read client context from `session_metadata`, inject diagnosis + modality into prompt |
| `app/prompts/definitions/note_generation.*` | Update system prompt to accept and use client clinical context |

### Frontend

| File | Change |
|------|--------|
| `frontend_next/lib/types/api.ts` | Expand `Client`, `ClientCreateRequest`, `ClientUpdateRequest` interfaces |
| `frontend_next/app/components/clients/ClientForm.tsx` | Add form sections for clinical info, risk flags, emergency contact |
| `frontend_next/app/clients/[id]/page.tsx` | Display expanded profile, add Edit button |
| `frontend_next/app/session/page.tsx` | Show risk flag banner when client has risk history |

---

## Out of Scope (V1)

- ICD-10 / DSM-5 code autocomplete or validation (free-text is sufficient for now)
- Structured medication interaction checking
- Treatment plan generation from diagnosis (future feature)
- Multi-therapist access to the same client (requires auth, which is a separate PRD)
- Medication change history / audit trail
- Client-facing intake form (therapist enters data for now)

---

## Dependency & Risk Summary

**Low risk, high reward.** This is primarily a data model expansion:
- MongoDB is schema-less — no migration needed. Old documents without new fields will simply have `null` values
- The existing `model_dump(exclude_unset=True)` pattern in `ClientService.update_client()` already handles partial updates correctly
- The biggest integration point is threading client context into `DocumentationFeature.execute()`, which currently receives only session-level metadata. This requires `SessionService.run_feature()` to fetch the client profile and include it in `session_metadata`

**The single highest-value change is connecting `diagnosis` + `treatment_modality` to the note generation prompt.** Even without the UI changes, a manually-set diagnosis field in MongoDB would immediately improve note quality. The UI just makes it accessible.
