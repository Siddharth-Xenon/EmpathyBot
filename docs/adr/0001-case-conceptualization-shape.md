# Case Conceptualization is a living, client-scoped artifact with a purpose-built CBT schema

**Context.** The codebase has two AI-generation patterns. (1) A *session-scoped* pipeline: `IAServiceFeature` implementations registered in `FEATURE_REGISTRY`, run via `run_feature(session_id)` → `execute(transcript, session_metadata)`, writing one session-linked artifact (doc-gen, analysis, summary). (2) A *client-scoped* service pattern: `PreSessionBriefService(db, user_id)`, served from the clients router, which synthesizes a client profile + mem0 memory + prior artifacts into a client-scoped artifact. A CBT case conceptualization is a longitudinal, per-client clinical *hypothesis* revised across the whole course of therapy, so it belongs with pattern (2), not (1).

**Decision.** We model it as a **living, client-scoped artifact** (one per `client_id`), generated from a **layered synthesis** of the client's Clinical Notes, mem0 memory, and raw transcripts. It uses a **purpose-built, relational CBT schema** (the "5 Ps" + a Beckian cognitive model linking core beliefs → intermediate beliefs/assumptions → automatic thoughts → reactions + maintenance cycles) rather than the flat `NoteTemplate` section system, and it evolves through **therapist-reviewed proposed revisions** — with version history, and therapist edits treated as authoritative — rather than regeneration.

**Considered & rejected.**
- *Per-session formulation* — wrong grain; it isn't a per-session note.
- *Template-driven multi-framework like doc-gen* — a flat section list can't represent the cognitive model's internal links, forcing a shallower formulation than the clinical model demands.
- *Regenerate-on-refresh* — destroys the therapist's authored hypothesis and the longitudinal narrative.

**Consequence.** Build it as a client-scoped service modelled on `PreSessionBriefService` (NOT as an `IAServiceFeature` in `FEATURE_REGISTRY`), served from the clients router, persisting a client-scoped artifact (`client_id` is already on the artifact model). It diverges from the pre-session brief in three deliberate ways: it **proposes reviewable revisions** instead of regenerate-and-replace; it **keeps version history** instead of delete-then-create; and **therapist edits are authoritative and preserved** across updates. The staleness mechanism can reuse the brief's session-log fingerprint. Do not "simplify" this onto the doc-gen / note-template path — the divergence is clinically driven, not an oversight.

**Resolved.** The CBT sub-model is confirmed with the practicing psychologist: **Beck's Cognitive Conceptualization Diagram + the 5 Ps**. The schema spine is locked to that model; switching to Padesky's 5-areas or Persons' formulation would be a schema rewrite and is out of scope.
