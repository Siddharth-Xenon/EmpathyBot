Empathy — Product Roadmap: What to Build Next
Context
The core workflow is complete end-to-end: create session → upload audio → transcribe → generate documentation. The LLM, transcription, source traceability, and risk detection are all working. But the product is not yet usable in a therapist's real daily practice because the value delivery chain breaks at the last step — there is no way to get the generated notes out of the app and into an EHR or patient record. This plan closes that gap and establishes the sequence to make the product genuinely usable day-to-day.

Current Gaps (Why the Product Isn't Used Daily Yet)
Gap	Impact	Effort
No export/copy of generated notes	Generated notes are trapped in browser. Therapist must retype into EHR manually. Kills the core value prop.	Low — pure frontend
No template selection UI	All docs use hardcoded fallback template. Therapist has no agency over SOAP vs DAP. Backend is fully wired.	Low — pure frontend, service layer already exists
Dashboard search/filter disconnected	Search input and tab filters render but have no handlers. Sessions pile up with no way to navigate.	Low — pure frontend, local state filter
Session date bug	handleCreateSession always sets date to new Date().toISOString() regardless of what therapist typed. Silent data correctness issue.	Low — 3-line fix in page.tsx
Speaker labels hardcoded	"Speaker 0 = Therapist" assumption — flips silently on mis-diarization.	Medium — needs backend model + PATCH endpoint
No transcript correction	Hinglish WER ~10-20%. Errors propagate directly into generated notes. Therapist can't fix them.	Medium — needs backend PATCH + frontend inline edit
Recommended Build Sequence (MoSCoW)
MUST — Close the core workflow loop (this sprint)
1. Export / Copy Documentation

Wire the existing Export button in DocumentationView to copy all sections to clipboard (navigator.clipboard.writeText())
Wire the existing Print button to window.print() with a print CSS that hides nav/sidebar
Format: walk content.content (sections array) → build Markdown string (section headers + content blocks)
File: frontend_next/app/session/page.tsx → DocumentationView component (~line 700+)
No backend changes required. ~2-4 hours.
2. Template Selection Dropdown at Generation Time

On session detail page load, call templatesService.listTemplates() and store result in state
Render a <select> dropdown above the feature sidebar (or inline in the "Documentation" feature row)
Pass selected templateId when calling handleFeatureClick("documentation")
Also thread templateId through the existing onRegenerate path (currently ignores it)
Files: frontend_next/app/session/page.tsx (state + UI), frontend_next/lib/api/sessions.ts (already wired)
No backend changes required. ~2-3 hours.
3. Dashboard Search + Tab Filtering (and Session Date Fix)

Wire <input> search to filter sessions array in local state by client_name and notes
Wire tab buttons (All/Upcoming/Completed/Archived) to filter by session.status
Fix session date bug: use the typed date from form state, not new Date() in handleCreateSession
File: frontend_next/app/page.tsx
No backend changes required. ~2-3 hours.
SHOULD — Make the product trustworthy (next sprint)
4. Speaker Label Reassignment
"Speaker 0 = Therapist" assumption — flips silently on mis-diarization. Add a button to switch the speaker labels.

5. Transcript Inline Editing

In TranscriptView, clicking a segment's text makes it contentEditable
On blur, PATCH /sessions/{id}/transcript/segments/{segment_id} updates the segment text in MongoDB
Corrected transcript flows into documentation generation automatically
Files: app/api/routes/sessions.py (new PATCH route), app/services/session_service.py, frontend_next/app/session/page.tsx
WILL NOT BUILD (for MVP)
Patient management / CRM — "Patients" nav link stays dead. Scope test: psychologist needs documentation, not another calendar.
Multi-user / auth — One user, move fast.
Template builder UI — Seed SOAP/DAP templates directly in MongoDB. Dropdown to pick is enough.
Insights/Sentiment Analysis UI — Raw JSON placeholder stays. Not in the core value loop.
Transcript change history / audit log — Simple inline edit is sufficient. No diff view needed.




Complexity: Low — the artifact storage, client grouping by client_name, and FEATURE_REGISTRY pattern are all already in place.

Critical Files
File	Role
frontend_next/app/session/page.tsx	Export, template dropdown, speaker labels, transcript edit (UI)
frontend_next/app/page.tsx	Dashboard search, tab filter, session date fix
frontend_next/lib/api/sessions.ts	Already has templateId param wired in runFeature()
frontend_next/lib/api/templates.ts	Fully implemented, just needs to be called from UI
app/api/routes/sessions.py	PATCH endpoints for speaker map + transcript segment edits
app/services/session_service.py	FEATURE_REGISTRY — add pre-session brief here later
app/services/ai_features/documentation_feature.py	Pattern to follow for new features
Verification
Export: Generate a doc → click Export → paste into Notepad → sections and content appear correctly formatted
Template selection: Create a DAP template via API → select it from dropdown → generate doc → confirm DAP sections appear
Search: Create 3 sessions with different client names → type partial name in search → only matching sessions show
Session date: Create a session with a specific date → verify the card shows that date, not today's date
