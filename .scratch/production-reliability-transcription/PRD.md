# PRD: Production-Reliable Transcription Pipeline

**Status:** ready-for-agent

## Problem Statement

A Therapist records a Session and uploads the audio so the system can produce the Transcript that every downstream Artifact depends on. Today that upload returns immediately while transcription runs inside the web process. If Cloud Run restarts, scales down, or throttles CPU after the response, the job silently disappears and the Session stays in `pending` indefinitely. Long recordings can also fail because the audio passes through the backend, which is capped at a 32 MiB HTTP request. When transcription fails, the Therapist sees a generic error with no recovery path, and the team receives no alert. The current design also has no good way to wait for a 15-minute Sarvam batch job: holding a Cloud Run request open for that long is fragile and pays for idle compute.

## Solution

Make the upload-to-Transcript path durable, recoverable, and observable without holding a long request open.

The browser uploads audio directly to Cloud Storage using a short-lived signed URL, so long Sessions no longer pass through the backend. The backend records a transcription job and enqueues an immediate Cloud Tasks task. A short worker submits the audio to Sarvam's batch API and schedules a delayed poll. Each poll checks Sarvam's status; when the job completes, a short request downloads the result, parses it, stores the Transcript, and marks the Session `transcribed`. Transient failures re-enqueue with backoff. A scheduled reaper recovers lost poll tasks and stale submissions.

The Therapist-facing experience stays familiar: the Session page shows upload and transcription progress, polling continues in the background, and the Transcript is there when they return. The existing multipart upload remains as a fallback.

## User Stories

1. As a Therapist, I want to upload a 60–90 minute Session recording without the upload failing because of a request-size limit, so that long Sessions are transcribed like short ones.
2. As a Therapist, I want the upload to continue after I close the browser tab, so that I can move on to my next Client instead of watching a progress screen.
3. As a Therapist, I want to return to the Session later and see the current transcription state, so that I do not have to remember whether the upload finished.
4. As a Therapist, I want to see a clear progress state while the audio is uploading, so that I know the file is moving and not frozen.
5. As a Therapist, I want to see that the Session is queued, submitting, or being processed by Sarvam, so that I understand the difference between "not started" and "working".
6. As a Therapist, I want a failed transcription to show a specific error, so that I can decide whether to retry or re-upload.
7. As a Therapist, I want a Retry action on a failed transcription, so that a transient provider failure does not force me to re-upload the audio.
8. As a Therapist, I want a retried transcription to show that it is running again, so that I know the retry was accepted.
9. As a Therapist, I want the Transcript to remain the source of truth, so that every Clinical Note, Pre-Session Brief, Case Conceptualization, and memory is grounded in the same text.
10. As a Therapist, I want a completed Transcript to appear even if memory extraction fails, so that a secondary feature cannot block the primary workflow.
11. As a Therapist, I want duplicate deliveries of the same task to be harmless, so that I never receive two Transcripts for one Session.
12. As a Therapist, I want a Session whose worker crashed or whose poll was lost to recover automatically, so that I do not have to notice and retry it myself.
13. As a Therapist, I want only my own Clients' audio and Transcripts to be reachable through upload, finalize, and retry actions, so that another Therapist can never touch my records.
14. As a Therapist, I want the upload URL to expire quickly, so that a leaked URL cannot be used indefinitely.
15. As a Therapist, I want the system to reject unsupported file types and oversized files before a long upload begins, so that I get immediate feedback.
16. As a Therapist, I want the audio to remain playable in the Session page after a direct upload, so that I can still review the recording while reading the Transcript.
17. As a Therapist, I want a Session that never finalized its upload to be handled predictably, so that abandoned uploads do not create phantom work.
18. As a Therapist, I want the existing multipart upload to keep working, so that the app remains usable if direct upload is disabled or unavailable.
19. As a Therapist on a slower connection, I want a direct upload to use the browser's native upload path, so that large files are not buffered through the application server.
20. As a Therapist, I want the Session status to become `transcribed` when the Transcript is stored, so that the Session list and Client profile reflect reality.
21. As a Therapist, I want the Transcript to remain editable after transcription, so that I can correct speaker text before generating a Clinical Note.
22. As a Therapist, I want documentation generation to behave the same after this change, so that the reliability work does not alter the clinical output.
23. As a Therapist, I want the Pre-Session Brief and Case Conceptualization to read the recovered Transcript, so that a retried Session still contributes to the Client's longitudinal record.
24. As a Therapist, I want a transcription that never finishes to stop retrying after a bounded time, so that the Session does not sit in `provider_processing` forever.
25. As the operator, I want an alert when a transcription fails permanently, so that I learn about it before the Therapist reports it.
26. As the operator, I want a reaper to requeue due polls, stale submissions, and stale queued jobs, so that a deploy or crash does not leave a Session stuck forever.
27. As the operator, I want structured failure logs that exclude Transcript text and Client details, so that I can diagnose issues without leaking PHI.
28. As the operator, I want a local development mode with a deterministic fake batch provider, so that I can exercise the full pipeline without calling Sarvam or spending API credits.
29. As the operator, I want a feature switch for direct-to-Cloud-Storage uploads, so that I can roll back to the multipart path without a code deploy.
30. As the operator, I want the worker endpoint to reject unauthenticated calls, so that the internal transcription trigger cannot be abused.
31. As the operator, I want a lost poll task to be recovered within a few minutes, so that a transient Cloud Tasks failure does not require manual intervention.
32. As the operator, I want to avoid exposing a public webhook endpoint, so that the transcription pipeline has a smaller security surface.

## Implementation Decisions

### Durable execution

- Transcription jobs run through a Cloud Tasks queue. The queue is used as a durable timer, not as the retry owner.
- The queue targets an internal HTTP endpoint on the same Cloud Run service.
- The internal endpoint is protected by Cloud Tasks OIDC; it verifies the token audience and the expected service-account email.
- Local development uses an in-process queue when Cloud Tasks is disabled. The local queue honors the same delay semantics.

### Delayed polling

- The worker never waits for Sarvam to finish. It submits the batch job and returns.
- Sarvam exposes `get_status(job_id)` and `get_job(job_id)`; the worker uses those on later poll tasks.
- Poll cadence is 60 seconds, with a maximum of 30 polls (30 minutes). A job that is still processing after that is marked `failed`.
- Submit retries are separate: up to 3 attempts with exponential backoff capped at 5 minutes.
- A reaper runs every 2 minutes and re-enqueues due polls, resets stale submissions, and enqueues stale queued jobs.

### Job state

The transcription record gains an explicit state machine:

```text
pending -> queued -> submitting -> provider_processing -> completed
                              \-> queued   (submit retry)
provider_processing -> provider_processing  (poll again)
provider_processing -> failed               (provider failed or poll limit)
```

- `pending` means an upload URL was issued but the client has not finalized the upload.
- `queued` means the job is ready to be submitted to Sarvam.
- `submitting` means a worker is uploading the audio and starting the Sarvam job.
- `provider_processing` means Sarvam has the job and a poll is scheduled.
- `completed` and `failed` are terminal.
- Each record carries `attempts`, `poll_attempts`, `provider_job_id`, `provider_state`, `next_poll_at`, `last_error`, `queued_at`, `started_at`, `finished_at`, `lease_expires_at`, and `poll_lease_expires_at`.

### Claims and idempotency

- A submit claim atomically moves `queued` → `submitting`. It increments `attempts` and sets a lease. A second delivery returns without submitting.
- A poll claim atomically takes a poll lease only when the current lease is absent or expired. It increments `poll_attempts`. A second delivery returns without polling.
- A completed or failed job is never submitted or polled again.
- The Transcript is written only after Sarvam reports the job complete and the result is downloaded successfully.
- Losing a poll task is safe: the reaper sees `next_poll_at <= now` and re-enqueues it.

### Retry policy

- Submit failures re-enqueue the job in `queued` with exponential backoff while `attempts < 3`; after that the job becomes `failed`.
- Poll errors release the poll lease and re-enqueue after the normal poll interval. If the poll attempt limit is reached, the job becomes `failed`.
- A Sarvam job that reports `failed` becomes `failed` immediately; retrying creates a new job.
- A manual Retry resets the job to `queued`, clears the provider job ID, attempt counts, and errors, then enqueues it immediately.

### Reaper

- Due polls: `provider_processing` jobs with `next_poll_at <= now` are enqueued immediately.
- Stale submissions: `submitting` jobs whose lease expired are reset to `queued` and enqueued.
- Stale queued: `queued` jobs older than the grace period are enqueued.
- `pending` jobs are not reaped: an upload URL was issued but no object was finalized, so there is nothing reliable to transcribe.

### Direct-to-Cloud-Storage upload

- A new endpoint issues a short-lived V4 signed PUT URL for a specific object key. The URL expires in 15 minutes.
- The object key is scoped by Therapist, Session, and a sanitized filename: `{user_id}/{session_id}/{timestamp}_{filename}`.
- The request must declare a supported audio content type and a size within the configured maximum (200 MiB).
- The browser uploads directly to Cloud Storage, then calls a finalize endpoint.
- Finalize verifies the object exists, checks its size and content type, records the audio path on the Session, marks the transcription `queued`, and enqueues the job.
- The backend needs permission to sign URLs through the IAM `signBlob` API on Cloud Run.
- Bucket CORS allows `PUT` from the Therapist-facing origin.
- The existing multipart upload endpoint remains, now enqueuing the job instead of starting an in-process task.
- Direct upload is behind a feature switch and is disabled by default until verified in staging.

### API contracts

- `POST /sessions/{session_id}/audio-upload-url` returns the signed URL, the Cloud Storage URI, the transcription ID, and the expiry. It returns `400` for unsupported type or size, `404` for an unowned Session, and `501` when direct upload is disabled.
- `POST /sessions/{session_id}/transcriptions/{transcription_id}/finalize` returns `202` after verifying the object and enqueuing. It returns `400` when the object is missing or invalid.
- `POST /sessions/{session_id}/transcriptions/{transcription_id}/retry` returns `202` for a failed job, `400` for a non-failed job, and `404` for an unowned Session or mismatched transcription.
- `POST /internal/tasks/transcribe` accepts a transcription ID and advances the state machine. It returns `204` for completed, failed, skipped, poll-scheduled, and retry-scheduled outcomes; unexpected internal errors return `503` so Cloud Tasks retries the delivery.
- `POST /internal/tasks/reap` returns counts for due polls, stale submissions, and stale queued jobs.
- The existing polling endpoint keeps its shape but exposes the new job metadata.

### Ownership

- Every Therapist-facing upload, finalize, and retry action resolves the Session through the owner-scoped repository before touching the transcription.
- The internal worker is not Therapist-facing; it uses the transcription's stored owner only to load the Session for memory extraction.
- A transcription ID that does not belong to the Session in the URL is treated as not found.

### Frontend behavior

- The Session page keeps polling. `queued`, `submitting`, and `provider_processing` are non-terminal states.
- Upload shows a percentage while the browser sends the file to Cloud Storage.
- A failed transcription shows the error and a Retry action.
- The frontend falls back to multipart upload when the direct-upload endpoint is disabled or signing is unavailable.
- No new frontend dependencies. Upload progress uses the browser's `XMLHttpRequest` progress events.

### Observability

- A permanent failure logs one structured line with the transcription ID, Session ID, submit attempt count, poll attempt count, and error class. It never logs Transcript text, audio bytes, Client names, or provider response bodies.
- A retryable failure logs one structured line with the same identifiers.
- A log-based Cloud Monitoring metric counts permanent failures, and an alert policy notifies the team when the count is greater than zero.
- Cloud Tasks queue depth and worker failures are visible in the Cloud console.

### Configuration and rollout

- Cloud Tasks is enabled in production and disabled locally.
- Direct upload is disabled by default, enabled after staging verification.
- Poll interval is 60 seconds in production and 2 seconds locally.
- The worker endpoint is authenticated, but the Cloud Run service itself may remain publicly invocable because Cloud Tasks needs to reach it.
- Rollout order: delayed polling with the existing multipart upload first; retry and reaper second; direct upload third; alerting and runbook before the first real user.

## Testing Decisions

Good tests exercise external behavior, not implementation details. They should fail when the Therapist-visible outcome is wrong and pass when the internal structure changes. Tests must not call Sarvam, Cloud Tasks, or Cloud Storage; those are replaced by fakes or monkeypatches.

### Test seams

We prefer existing seams and the highest seam that can prove the behavior.

| Seam | What it proves | Used for |
|------|----------------|----------|
| HTTP API seam (FastAPI route + dependency overrides) | Status codes, ownership, response shapes, enqueue side effects | Upload URL, finalize, retry, worker, reaper |
| Job-service seam with in-memory repositories, a fake batch provider, and a fake queue | Submit, poll scheduling, completion, retry, terminal failure, memory-failure isolation | `TranscriptionJobService.advance` |
| Repository integration seam against `empathy_test` | Atomic submit/poll claims, lease expiry, due-poll selection, idempotency | Transcription job state transitions |
| Frontend API-client seam with mocked `fetch` | Request shapes, direct-upload fallback, retry call | Direct upload and retry client methods |
| Manual cloud E2E | Real Cloud Tasks, GCS, CORS, IAM, Sarvam | Staging verification before launch |

The HTTP API seam is the highest existing seam and is preferred for route behavior. The job-service seam is the highest seam that can prove the submit/poll state machine without a real queue. The repository seam is used only for the atomic claims, which cannot be proven through the service fakes.

### Prior art

- `tests/test_case_conceptualization.py` — service-level tests with in-memory repository fakes and a stubbed LLM.
- `tests/test_case_conceptualization_api.py` — API tests with `httpx.AsyncClient` and dependency overrides.
- `tests/test_auth.py` — real-auth tests with the `@pytest.mark.real_auth` marker.
- `frontend_next/tests/clients-conceptualization.test.cjs` — Node's built-in test runner with a small TypeScript transpile shim and a mocked `fetch`.

### Behavior pinned by tests

- A duplicate Cloud Tasks delivery does not submit or poll twice.
- A submit claim is exclusive and increments `attempts`.
- A poll claim is exclusive and increments `poll_attempts`.
- A processing poll schedules another poll.
- A completed poll stores the Transcript and marks the Session `transcribed`.
- A failed Sarvam job becomes `failed` with a visible error.
- The poll limit marks a never-finishing job `failed`.
- A submit retry re-enqueues, and a third submit failure becomes terminal.
- The reaper requeues due polls, resets stale submissions, and leaves completed jobs untouched.
- A manual Retry resets a failed job and enqueues it.
- Finalize rejects a missing or wrongly typed object and never enqueues it.
- Upload-URL, finalize, and retry return `404` for another Therapist's Session.
- Memory extraction failure does not change the transcription outcome.
- The frontend treats `queued`, `submitting`, and `provider_processing` as in-progress and falls back to multipart when direct upload is unavailable.
- No test touches the `empathy` or `empathy_staging` database; `pytest` pins `empathy_test`.

## Out of Scope

- Sarvam's completion webhook/callback. The SDK supports it, but delayed polling was chosen to avoid a public callback endpoint and its authentication surface.
- Holding a long Cloud Run request open for Sarvam.
- Email, SMS, or in-app notifications when transcription finishes or fails.
- Horizontal scaling, multi-region deployment, or queue sharding. The target is 5–10 users per day.
- Streaming or real-time transcription.
- Resuming a transcription from the exact provider failure point. A retry creates a new Sarvam job.
- Audio de-duplication or content hashing.
- Migrating the legacy standalone `/transcribe` endpoint to durable jobs.
- Reworking browser recording, telehealth capture, or the IndexedDB recovery flow.
- Billing, quotas, and per-Therapist rate limiting.
- Data retention, hard deletion, export, audit logging, and the broader PHI hardening workstream.
- Clinical review or prompt changes for Case Conceptualization.
- Redesigning the Session page beyond upload progress, status handling, and a Retry action.
- Choosing Cloud Run Jobs or Pub/Sub instead of Cloud Tasks.

## Further Notes

- The target volume is 5–10 users per day. Optimize for correctness, recoverability, and visibility, not throughput.
- The implementation plan is in [2026-11-02-production-reliability-transcription.md](../../docs/superpowers/plans/2026-11-02-production-reliability-transcription.md).
- The existing frontend already polls for transcription status and already has an IndexedDB backup for recordings. This PRD builds on those behaviors rather than replacing them.
- The largest external risks are IAM configuration for signed URLs, the Cloud Tasks OIDC audience matching the Cloud Run service URL, and Sarvam job-state mapping.
- A staging run with `TRANSCRIPTION_PROVIDER=fake_fail` must prove the submit-retry, provider-failure, poll-limit, reaper, and alert paths before direct upload is enabled in production.
- Delayed polling reduces the Cloud Run cost per Session from roughly 15 minutes of held request time to roughly 60–75 seconds of short submit/poll/fetch requests. At the target volume this is within the Cloud Run free tier; Cloud Tasks is also free at this volume. The dominant cost remains Sarvam per audio hour.
- The `ready-for-agent` label means the implementation issues can be generated from this PRD without further triage.
