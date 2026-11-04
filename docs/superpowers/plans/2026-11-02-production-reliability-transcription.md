# Production-Reliable Transcription Pipeline Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make session audio upload → transcription → notes durable and recoverable on Cloud Run without holding a long request open, and remove the 32 MiB upload ceiling.

**Architecture:** The browser uploads audio directly to GCS via a short-lived signed PUT URL. The backend records a job and enqueues an immediate Cloud Tasks task. A short worker submits the audio to Sarvam's batch API and schedules a delayed poll task. Each poll checks Sarvam's status; when the job completes, a short request downloads the result, stores the Transcript, and marks the Session `transcribed`. Transient failures re-enqueue with backoff. A reaper recovers lost poll tasks and stale submissions. The existing polling endpoint and UI remain the primary UX.

**Tech Stack:** FastAPI, Motor/MongoDB, `google-cloud-tasks`, `google-cloud-storage`, `sarvamai`, Cloud Run, Cloud Scheduler, Next.js/TypeScript.

**Spec:** This document, § Design Decisions (approved 2026-11-02).

## Design Decisions

- **Delayed polling, not a blocking wait and not a webhook.** The Sarvam SDK exposes `wait_until_complete`, but that is a polling loop. We submit the job, return immediately, and let Cloud Tasks wake us up to poll. This avoids paying for a 15-minute idle Cloud Run request and avoids exposing and authenticating a public callback endpoint.
- Cloud Tasks is used as a durable timer. The job service owns retry policy; Cloud Tasks also retries task delivery as a safety net.
- Poll cadence: every 60 seconds, up to 30 polls (30 minutes), then terminal failure.
- Submit retries: up to 3 attempts, with exponential backoff capped at 5 minutes.
- A reaper runs every 2 minutes and requeues due polls, stale submissions, and stale queued jobs.
- Direct uploads use a signed PUT URL. The existing multipart endpoint stays as a fallback for older clients and local dev.
- Local development: `CLOUD_TASKS_ENABLED=false` runs the queue in-process; `TRANSCRIPTION_PROVIDER=fake` uses a fake batch provider. Set `TRANSCRIPTION_POLL_INTERVAL_SECONDS=2` locally so the loop is quick.
- Direct upload is behind `AUDIO_DIRECT_UPLOAD_ENABLED` (default `false`) until verified in staging. The frontend falls back to multipart when the endpoint returns `501`.

## Global Constraints

- Python 3.12; no new frontend dependencies.
- Cloud Run request timeout stays at `1800` seconds. No request should approach it after this change, but a large audio upload to Sarvam can take several minutes.
- `MAX_AUDIO_UPLOAD_BYTES=209715200` (200 MiB). Allowed content types: `audio/mpeg`, `audio/mp4`, `audio/wav`, `audio/webm`, `audio/ogg`, `audio/x-m4a`.
- GCS object keys: `{user_id}/{session_id}/{timestamp}_{sanitized_filename}`.
- `TRANSCRIPTION_POLL_INTERVAL_SECONDS=60`, `TRANSCRIPTION_MAX_POLL_ATTEMPTS=30`, `TRANSCRIPTION_SUBMIT_MAX_ATTEMPTS=3`.
- Never log transcript text, audio bytes, provider responses, or client names.
- Every `/sessions/*` route remains owner-scoped; `/internal/tasks/*` is OIDC-protected.
- `pytest` uses `empathy_test`; tests must never touch `empathy` or `empathy_staging`.
- Commit after every task. Do not batch tasks into one commit.

## Review Focus

| # | Failure mode | Expected behavior | Owning task |
|---|--------------|-------------------|-------------|
| 1 | Cloud Tasks delivers the same task twice | Second claim returns `None`; completed transcript is not overwritten | 1, 3, 4 |
| 2 | Worker crashes during submit or poll | Lease expires; reaper requeues the job | 1, 8 |
| 3 | Sarvam job fails permanently | Status becomes `failed`, error is visible, retry works | 3, 7 |
| 4 | Sarvam job never finishes | Poll attempt limit marks it `failed` instead of looping forever | 1, 3 |
| 5 | Poll task is lost | Reaper finds `next_poll_at <= now` and re-enqueues | 1, 8 |
| 6 | 60+ minute recording | Direct-to-GCS path avoids the 32 MiB Cloud Run request cap | 9, 10 |
| 7 | Cross-therapist upload/finalize/retry | Returns `404`, never touches the other therapist's record | 7, 9 |
| 8 | Object missing or wrong content type at finalize | Rejects with `400`/`404` and does not enqueue | 9 |
| 9 | mem0 extraction fails | Transcription still completes; failure is logged only | 3 |

## File Structure

| File | Responsibility |
|------|----------------|
| `app/config.py` | Cloud Tasks, GCS, retry, poll, and upload settings |
| `app/models/transcription.py` | `submitting`/`provider_processing` states and job metadata |
| `app/repositories/artifact_repository.py` | Atomic claims, poll scheduling, job state transitions |
| `app/services/transcription/base.py` | Add the batch provider interface |
| `app/services/transcription/sarvam_provider.py` | Implement submit/poll/fetch |
| `app/services/transcription/fake_provider.py` | Deterministic batch provider for local/E2E |
| `app/services/transcription_job_service.py` | One `advance()` call per task: submit or poll |
| `app/services/transcription_queue.py` | Local and Cloud Tasks queues with a delay |
| `app/services/gcs_service.py` | Signed PUT URL, object metadata, delete |
| `app/services/session_service.py` | Upload URL, finalize, retry; enqueue instead of blocking |
| `app/api/routes/sessions.py` | Upload URL / finalize / retry endpoints |
| `app/api/routes/internal_tasks.py` | OIDC-protected worker and reaper |
| `app/main.py` | Mount `/internal/tasks` |
| `app/services/transcription_service.py` | Register `fake` and `fake_fail` providers |
| `frontend_next/lib/types/api.ts` | New upload/job types and statuses |
| `frontend_next/lib/api/transcribe.ts` | Direct upload, fallback, retry, polling |
| `frontend_next/app/components/session/SessionIngestion.tsx` | Upload progress, resume logic, retry UI |
| `deploy/gcs-cors.json` | Bucket CORS for browser PUTs |
| `deploy/transcription-pipeline-runbook.md` | Queue/IAM/Scheduler/alert setup and verification |
| `cloudbuild.yaml` | 1800 s timeout and post-deploy worker URL |

---

### Task 1: Job state in the transcription model and repository

**Files:**
- Modify: `app/models/transcription.py`
- Modify: `app/repositories/artifact_repository.py:7-79`
- Test: `tests/test_transcription_repository.py`

**Interfaces:**
- Consumes: existing `TranscriptionRepository.create`, `.get_by_id`, `.get_by_session`.
- Produces:
  - `TranscriptionStatus.QUEUED`, `.SUBMITTING`, `.PROVIDER_PROCESSING`
  - `TranscriptionRepository.mark_queued(transcription_id: str) -> bool`
  - `claim_for_submission(transcription_id: str, lease_seconds: int) -> Optional[dict]`
  - `mark_provider_processing(transcription_id: str, provider_job_id: str, provider_state: str, next_poll_at: datetime) -> bool`
  - `claim_for_poll(transcription_id: str, lease_seconds: int) -> Optional[dict]`
  - `release_poll(transcription_id: str, provider_state: str, next_poll_at: datetime) -> bool`
  - `mark_completed(transcription_id: str, transcript: list) -> bool`
  - `mark_failed_terminal(transcription_id: str, error: str) -> bool`
  - `reset_for_retry(transcription_id: str) -> bool`
  - `list_due_polls(now: datetime, limit: int) -> List[dict]`
  - `list_stale_submissions(now: datetime, limit: int) -> List[dict]`
  - `list_stale_queued(older_than: datetime, limit: int) -> List[dict]`

- [ ] **Step 1: Write failing repository tests**

Create `tests/test_transcription_repository.py` covering exclusive submit claim, provider-processing transition, exclusive poll claim, due-poll selection, terminal failure, and retry reset:

```python
@pytest.mark.asyncio
async def test_submit_claim_is_exclusive():
    db = await get_database()
    repo = TranscriptionRepository(db)
    tid = await repo.create(session_id="s1", provider="fake", raw_audio_path="gs://b/a.wav", user_id="u1")
    await repo.mark_queued(tid)
    first = await repo.claim_for_submission(tid, lease_seconds=60)
    second = await repo.claim_for_submission(tid, lease_seconds=60)
    assert first is not None and first["status"] == "submitting" and first["attempts"] == 1
    assert second is None
    await db["transcriptions"].delete_one({"_id": ObjectId(tid)})


@pytest.mark.asyncio
async def test_poll_claim_is_exclusive_and_counts_attempts():
    db = await get_database()
    repo = TranscriptionRepository(db)
    tid = await repo.create(session_id="s1", provider="fake", raw_audio_path="gs://b/a.wav", user_id="u1")
    await repo.mark_queued(tid)
    await repo.claim_for_submission(tid, lease_seconds=60)
    await repo.mark_provider_processing(tid, "job-1", "processing", datetime.utcnow())
    first = await repo.claim_for_poll(tid, lease_seconds=60)
    second = await repo.claim_for_poll(tid, lease_seconds=60)
    assert first is not None and first["poll_attempts"] == 1
    assert second is None
    await db["transcriptions"].delete_one({"_id": ObjectId(tid)})


@pytest.mark.asyncio
async def test_due_polls_and_retry_reset():
    db = await get_database()
    repo = TranscriptionRepository(db)
    tid = await repo.create(session_id="s1", provider="fake", raw_audio_path="gs://b/a.wav", user_id="u1")
    await repo.mark_queued(tid)
    await repo.claim_for_submission(tid, lease_seconds=60)
    await repo.mark_provider_processing(tid, "job-1", "processing", datetime.utcnow() - timedelta(minutes=1))
    due = await repo.list_due_polls(datetime.utcnow(), limit=10)
    assert any(d["_id"] == tid for d in due)

    await repo.mark_failed_terminal(tid, "provider exploded")
    assert (await repo.get_by_id(tid))["status"] == "failed"
    assert await repo.reset_for_retry(tid) is True
    doc = await repo.get_by_id(tid)
    assert doc["status"] == "queued"
    assert doc["attempts"] == 0 and doc["poll_attempts"] == 0
    assert doc["provider_job_id"] is None and doc["error"] is None
    await db["transcriptions"].delete_one({"_id": ObjectId(tid)})
```

Add tests for `list_stale_submissions` (expired `lease_expires_at`) and `list_stale_queued` (old `queued_at`).

- [ ] **Step 2: Run tests to verify they fail**

Run: `pytest tests/test_transcription_repository.py -v`

Expected: `AttributeError` for the new repository methods.

- [ ] **Step 3: Add model fields and repository methods**

In `app/models/transcription.py`, add `QUEUED`, `SUBMITTING`, and `PROVIDER_PROCESSING` to `TranscriptionStatus`, and add to `TranscriptionInDB` and `TranscriptionResponse`:

```python
attempts: int = 0
poll_attempts: int = 0
provider_job_id: Optional[str] = None
provider_state: Optional[str] = None
next_poll_at: Optional[datetime] = None
last_error: Optional[str] = None
queued_at: Optional[datetime] = None
started_at: Optional[datetime] = None
finished_at: Optional[datetime] = None
lease_expires_at: Optional[datetime] = None
poll_lease_expires_at: Optional[datetime] = None
```

Implement the transitions with `find_one_and_update` / `update_one`:

- `mark_queued`: set `queued`, `queued_at`, and clear `lease_expires_at`, `poll_lease_expires_at`, and `provider_job_id`.
- `claim_for_submission`: only `queued` → `submitting`; set `lease_expires_at`; `$inc attempts`.
- `mark_provider_processing`: only `submitting` → `provider_processing`; set `provider_job_id`, `provider_state`, `next_poll_at`; clear `lease_expires_at`.
- `claim_for_poll`: only `provider_processing` where `poll_lease_expires_at` is null or expired; set a poll lease; `$inc poll_attempts`.
- `release_poll`: clear the poll lease; set `provider_state` and `next_poll_at`.
- `mark_completed` / `mark_failed_terminal`: clear both leases, set `finished_at`.
- `reset_for_retry`: set `queued`, clear provider fields, attempts, poll attempts, errors, leases, and `next_poll_at`.
- `list_due_polls`: `provider_processing` with `next_poll_at <= now`.
- `list_stale_submissions`: `submitting` with `lease_expires_at < now`.
- `list_stale_queued`: `queued` with `queued_at < older_than`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pytest tests/test_transcription_repository.py -v`

Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add app/models/transcription.py app/repositories/artifact_repository.py tests/test_transcription_repository.py
git commit -m "feat(transcription): add delayed-polling job state and atomic claims"
```

---

### Task 2: Batch provider interface and fake providers

**Files:**
- Modify: `app/services/transcription/base.py`
- Modify: `app/services/transcription/sarvam_provider.py`
- Create: `app/services/transcription/fake_provider.py`
- Modify: `app/services/transcription_service.py`
- Test: `tests/test_transcription_providers.py`

**Interfaces:**
- Consumes: `sarvamai` SDK (`speech_to_text_job.create_job`, `get_status`, `get_job`, `get_file_results`, `download_outputs`).
- Produces:
  - `ProviderJobState` enum: `PROCESSING`, `COMPLETED`, `FAILED`.
  - `ProviderJobStatus` dataclass with `state: ProviderJobState` and `error: str | None`.
  - `BatchTranscriptionProvider(ABC)` with `submit(audio_file_path) -> str`, `poll(provider_job_id) -> ProviderJobStatus`, `fetch_transcript(provider_job_id) -> List[TranscriptSegment]`.
  - `SarvamProvider` implements the batch interface in addition to `transcribe`.
  - `FakeBatchProvider` and `FailingFakeBatchProvider`.
  - `TranscriptionService._get_provider` registers `fake` and `fake_fail`.

- [ ] **Step 1: Write failing provider tests**

Create `tests/test_transcription_providers.py`:

```python
def test_fake_batch_provider_completes_after_configured_polls():
    provider = FakeBatchProvider(polls_before_complete=2)
    job_id = provider.submit("gs://b/a.wav")
    assert provider.poll(job_id).state == ProviderJobState.PROCESSING
    assert provider.poll(job_id).state == ProviderJobState.COMPLETED
    segments = provider.fetch_transcript(job_id)
    assert [s.speaker for s in segments] == ["Speaker 0", "Speaker 1"]


def test_failing_batch_provider_reports_failed():
    provider = FailingFakeBatchProvider()
    job_id = provider.submit("gs://b/a.wav")
    assert provider.poll(job_id).state == ProviderJobState.FAILED


def test_sarvam_provider_maps_job_state(monkeypatch):
    provider = SarvamProvider()
    monkeypatch.setattr(
        provider.client.speech_to_text_job,
        "get_status",
        lambda job_id: SimpleNamespace(job_state="Completed"),
    )
    assert provider.poll("job-1").state == ProviderJobState.COMPLETED
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pytest tests/test_transcription_providers.py -v`

Expected: import error for `ProviderJobState` / `FakeBatchProvider`.

- [ ] **Step 3: Implement the interface and providers**

In `app/services/transcription/base.py`, add the enum, dataclass, and ABC. Keep `TranscriptionProvider.transcribe` for the legacy `/transcribe` route and local synchronous use.

In `SarvamProvider`:

- `submit`: download the `gs://` audio to a temp file, create the job with the existing model/mode/diarization settings, upload, `start()`, return `job.job_id`. Delete the temp file in `finally`.
- `poll`: `self.client.speech_to_text_job.get_status(job_id)`; map `job_state.lower()`: `completed` → `COMPLETED`, `failed` → `FAILED`, anything else → `PROCESSING`.
- `fetch_transcript`: `get_job(job_id)`, call `get_file_results()`; if no successful files, raise `RuntimeError` with the first error; `download_outputs` to a `TemporaryDirectory`; parse the first `*.json` with the existing `_parse_json_result`; clean up.
- Keep `transcribe` as `submit` + `wait_until_complete` + `fetch_transcript` for the standalone `/transcribe` route.

`FakeBatchProvider` keeps an in-memory dict keyed by job ID with a remaining-poll count. `FailingFakeBatchProvider` returns `FAILED`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pytest tests/test_transcription_providers.py -v`

Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add app/services/transcription/base.py app/services/transcription/sarvam_provider.py app/services/transcription/fake_provider.py app/services/transcription_service.py tests/test_transcription_providers.py
git commit -m "feat(transcription): add batch provider interface and fakes"
```

---

### Task 3: Job service `advance()` for submit and poll

**Files:**
- Create: `app/services/transcription_job_service.py`
- Test: `tests/test_transcription_job_service.py`

**Interfaces:**
- Consumes: repository methods from Task 1, `BatchTranscriptionProvider` from Task 2.
- Produces:
  - `TranscriptionJobService(db, provider=None, transcription_repo=None, session_repo=None, queue=None)`
  - `async def advance(transcription_id: str) -> Literal["completed", "failed", "poll_scheduled", "retry_scheduled", "skipped"]`
  - `_backoff_seconds(attempts: int) -> int` (10, 20, 40, … capped at 300).

- [ ] **Step 1: Write failing job-service tests**

Use in-memory fake repositories (mirror `tests/test_case_conceptualization.py`) and a fake queue that records `(transcription_id, delay_seconds)`:

```python
async def test_submit_moves_to_provider_processing_and_schedules_poll():
    service, repo, queue = make_service()
    assert await service.advance("t1") == "poll_scheduled"
    assert repo.docs["t1"]["status"] == "provider_processing"
    assert repo.docs["t1"]["provider_job_id"] == "job-1"
    assert queue.calls == [("t1", 60)]


async def test_processing_poll_reschedules():
    service, repo, queue = make_service(provider=FakeBatchProvider(polls_before_complete=3))
    await service.advance("t1")  # submit
    assert await service.advance("t1") == "poll_scheduled"
    assert queue.calls[-1] == ("t1", 60)


async def test_completed_poll_stores_transcript_and_updates_session():
    service, repo, _ = make_service(provider=FakeBatchProvider(polls_before_complete=0))
    await service.advance("t1")
    assert await service.advance("t1") == "completed"
    assert repo.docs["t1"]["status"] == "completed"
    assert session_repo.statuses["s1"] == "transcribed"


async def test_poll_limit_marks_failed(monkeypatch):
    monkeypatch.setattr("app.services.transcription_job_service.settings.transcription_max_poll_attempts", 2)
    service, repo, _ = make_service(provider=FakeBatchProvider(polls_before_complete=99))
    await service.advance("t1")  # submit
    assert await service.advance("t1") == "poll_scheduled"  # poll 1
    assert await service.advance("t1") == "poll_scheduled"  # poll 2
    assert await service.advance("t1") == "failed"          # poll 3 exceeds the limit
    assert repo.docs["t1"]["status"] == "failed"


async def test_submit_retry_then_terminal_failure(monkeypatch):
    monkeypatch.setattr("app.services.transcription_job_service.settings.transcription_submit_max_attempts", 2)
    service, repo, queue = make_service(provider=FailingOnSubmitProvider())
    assert await service.advance("t1") == "retry_scheduled"
    assert repo.docs["t1"]["status"] == "queued"
    assert await service.advance("t1") == "failed"
    assert repo.docs["t1"]["status"] == "failed"


async def test_memory_failure_does_not_fail_transcription(monkeypatch):
    monkeypatch.setattr("app.services.transcription_job_service.settings.mem0_enabled", True)
    service, repo, _ = make_service(provider=FakeBatchProvider(polls_before_complete=0), memory_factory=FailingMemory)
    await service.advance("t1")
    assert await service.advance("t1") == "completed"
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pytest tests/test_transcription_job_service.py -v`

Expected: import error for `TranscriptionJobService`.

- [ ] **Step 3: Implement `advance()`**

Pseudo-flow:

1. Load the document. If missing or `completed`/`failed`, return `"skipped"`.
2. `queued`: `claim_for_submission`. If `None`, return `"skipped"`. Call `provider.submit` via `asyncio.to_thread`. On success, `mark_provider_processing` with `next_poll_at = now + poll_interval`, enqueue with `delay_seconds=poll_interval`, return `"poll_scheduled"`. On failure, if `attempts >= submit_max`, mark terminal and return `"failed"`; otherwise `mark_queued`, enqueue with `_backoff_seconds(attempts)`, return `"retry_scheduled"`.
3. `submitting`: if the lease expired, `mark_queued` and enqueue immediately; return `"retry_scheduled"`. Otherwise `"skipped"`.
4. `provider_processing`: `claim_for_poll`. If `None`, `"skipped"`. If `poll_attempts > max_poll_attempts`, mark terminal and return `"failed"`. Call `provider.poll` via `asyncio.to_thread`.
   - `COMPLETED`: `fetch_transcript`, `mark_completed`, update the Session to `transcribed`, run memory extraction in a guarded block, return `"completed"`.
   - `FAILED`: `mark_failed_terminal` with the provider error, return `"failed"`.
   - `PROCESSING`: `release_poll` with the next poll time, enqueue with `delay_seconds=poll_interval`, return `"poll_scheduled"`.
   - Exception: if poll attempts are exhausted, mark terminal; otherwise `release_poll` and enqueue with `poll_interval`, return `"retry_scheduled"`.
5. `pending`: return `"skipped"` (not finalized yet).

- [ ] **Step 4: Run tests to verify they pass**

Run: `pytest tests/test_transcription_job_service.py -v`

Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add app/services/transcription_job_service.py tests/test_transcription_job_service.py
git commit -m "feat(transcription): add submit-and-poll job service"
```

---

### Task 4: Delayed queue and internal worker endpoint

**Files:**
- Create: `app/services/transcription_queue.py`
- Modify: `app/config.py`
- Modify: `requirements.txt`
- Create: `app/api/routes/internal_tasks.py`
- Modify: `app/main.py:40-45`
- Test: `tests/test_transcription_queue.py`, `tests/test_internal_tasks.py`

**Interfaces:**
- Consumes: `TranscriptionJobService` from Task 3.
- Produces:
  - `TranscriptionQueue(ABC)` with `async def enqueue(transcription_id: str, delay_seconds: int = 0) -> None`.
  - `LocalTranscriptionQueue(db)` and `CloudTasksTranscriptionQueue(...)`.
  - `build_transcription_queue(db)`.
  - `build_cloud_task_request(transcription_id, worker_url, service_account_email, audience, delay_seconds) -> dict`.
  - `POST /internal/tasks/transcribe` with `{"transcription_id": str}` → `204`.
  - `verify_internal_task(request) -> None`.
  - `get_transcription_job_service()` dependency.

- [ ] **Step 1: Write failing queue and endpoint tests**

Queue tests:

```python
def test_cloud_task_request_includes_schedule_time():
    task = build_cloud_task_request("t1", worker_url, "sa@example.com", audience, delay_seconds=60)
    assert task["schedule_time"] is not None
    assert task["http_request"]["body"] == b'{"transcription_id": "t1"}'
```

Endpoint tests:

```python
async def test_worker_returns_204_for_all_outcomes(async_client, monkeypatch):
    monkeypatch.setattr("app.api.routes.internal_tasks.settings.cloud_tasks_enabled", False)
    app.dependency_overrides[get_transcription_job_service] = lambda: FakeJobService("poll_scheduled")
    resp = await async_client.post("/internal/tasks/transcribe", json={"transcription_id": "t1"})
    assert resp.status_code == 204


async def test_worker_requires_oidc_when_enabled(async_client, monkeypatch):
    monkeypatch.setattr("app.api.routes.internal_tasks.settings.cloud_tasks_enabled", True)
    resp = await async_client.post("/internal/tasks/transcribe", json={"transcription_id": "t1"})
    assert resp.status_code == 401
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pytest tests/test_transcription_queue.py tests/test_internal_tasks.py -v`

Expected: import error / `404`.

- [ ] **Step 3: Implement settings, queue, and endpoint**

Add to `app/config.py`:

```python
cloud_tasks_enabled: bool = False
cloud_tasks_project: str = ""
cloud_tasks_location: str = "asia-south1"
cloud_tasks_queue: str = "transcription-jobs"
cloud_tasks_worker_url: str = ""
cloud_tasks_service_account_email: str = ""
cloud_tasks_audience: str = ""
transcription_poll_interval_seconds: int = 60
transcription_max_poll_attempts: int = 30
transcription_submit_max_attempts: int = 3
transcription_submit_lease_seconds: int = 900
transcription_reaper_grace_seconds: int = 600
transcription_reaper_batch_size: int = 20
audio_direct_upload_enabled: bool = False
audio_upload_url_ttl_seconds: int = 900
max_audio_upload_bytes: int = 209_715_200
gcs_bucket_name: str = "empathy-audio-uploads-project-8ce44e60-1ef1-431b-b4f"
gcs_signing_service_account_email: str = ""
```

Add `google-cloud-tasks>=2.16.0` to `requirements.txt`.

`CloudTasksTranscriptionQueue.enqueue` sets `schedule_time` to `now + delay_seconds` and posts to the worker URL with OIDC. `LocalTranscriptionQueue` sleeps the delay in a background task, then calls `TranscriptionJobService(db).advance(id)`. It keeps strong task references and exposes `drain()` for tests.

`verify_internal_task` skips verification when `cloud_tasks_enabled` is false; otherwise verifies the OIDC token audience and the service-account email.

The route calls `advance` and returns `204` for every outcome. Unexpected exceptions return `503` so Cloud Tasks retries the delivery.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pytest tests/test_transcription_queue.py tests/test_internal_tasks.py -v`

Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add app/config.py requirements.txt app/services/transcription_queue.py app/api/routes/internal_tasks.py app/main.py tests/test_transcription_queue.py tests/test_internal_tasks.py
git commit -m "feat(transcription): add delayed queue and worker endpoint"
```

---

### Task 5: Make the upload route enqueue instead of blocking

**Files:**
- Modify: `app/services/session_service.py:118-212`
- Test: `tests/test_sessions_audio_upload.py`

**Interfaces:**
- Consumes: `TranscriptionQueue` and `build_transcription_queue` from Task 4.
- Produces:
  - `SessionService.__init__(db, user_id, queue: TranscriptionQueue | None = None)`
  - `upload_audio` creates the transcription in `queued`, uploads to GCS, then `await self.queue.enqueue(transcription_id)`.
  - The response keeps `transcription_status: "queued"`.
  - `_run_transcription_job` and `_BACKGROUND_TASKS` are removed.

- [ ] **Step 1: Write the failing upload test**

```python
class RecordingQueue(TranscriptionQueue):
    def __init__(self):
        self.calls = []
    async def enqueue(self, transcription_id: str, delay_seconds: int = 0) -> None:
        self.calls.append((transcription_id, delay_seconds))


@pytest.mark.asyncio
async def test_upload_enqueues_once_and_returns_202(monkeypatch):
    # monkeypatch app.services.session_service.storage.Client with a fake
    queue = RecordingQueue()
    service = SessionService(db, TEST_USER.id, queue=queue)
    result = await service.upload_audio(session_id, fake_upload_file)
    assert result["transcription_status"] == "queued"
    assert queue.calls == [(result["transcription_id"], 0)]
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pytest tests/test_sessions_audio_upload.py -v`

Expected: `SessionService.__init__` rejects the `queue` argument, or the old blocking path runs.

- [ ] **Step 3: Replace the blocking path with the queue**

Add the optional `queue` argument. In `upload_audio`, create the transcription, `mark_queued`, and `await self.queue.enqueue(transcription_id)`. Delete `_run_transcription_job` and `_BACKGROUND_TASKS`; memory extraction now lives in the job service.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pytest tests/test_sessions_audio_upload.py tests/test_sessions_api.py -v`

Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add app/services/session_service.py app/api/dependencies.py tests/test_sessions_audio_upload.py
git commit -m "feat(transcription): enqueue uploads for delayed polling"
```

---

### Task 6: Retry endpoint and frontend status handling

**Files:**
- Modify: `app/services/session_service.py`
- Modify: `app/api/routes/sessions.py`
- Modify: `frontend_next/lib/types/api.ts:86-116`
- Modify: `frontend_next/lib/api/transcribe.ts:47-101`
- Modify: `frontend_next/app/components/session/SessionIngestion.tsx:50-105`
- Test: `tests/test_transcription_retry.py`, `frontend_next/tests/transcribe-retry.test.cjs`

**Interfaces:**
- Consumes: `SessionService.upload_audio` and the queue from Task 5.
- Produces:
  - `SessionService.retry_transcription(session_id: str, transcription_id: str) -> dict`
  - `POST /sessions/{session_id}/transcriptions/{transcription_id}/retry` → `202`
  - `transcribeService.retryTranscription(sessionId, transcriptionId)`
  - `TranscriptionStatus`: `'pending' | 'queued' | 'submitting' | 'provider_processing' | 'completed' | 'failed'`
  - `Transcription` gains `attempts`, `poll_attempts`, `provider_job_id`, `provider_state`, `next_poll_at`, `last_error`, `queued_at`, `started_at`, `finished_at`.

- [ ] **Step 1: Write failing retry tests**

Backend:

```python
async def test_retry_only_failed_jobs(async_client, monkeypatch):
    resp = await async_client.post(f"/sessions/{sid}/transcriptions/{tid}/retry")
    assert resp.status_code == 202
    doc = await db["transcriptions"].find_one({"_id": ObjectId(tid)})
    assert doc["status"] == "queued"


async def test_retry_rejects_completed_and_unowned(async_client):
    assert (await async_client.post(f"/sessions/{sid}/transcriptions/{completed_tid}/retry")).status_code == 400
    assert (await async_client.post(f"/sessions/{other_sid}/transcriptions/{other_tid}/retry")).status_code == 404
```

Frontend: mock `fetch`, assert the retry POST URL and body.

- [ ] **Step 2: Run tests to verify they fail**

Run: `pytest tests/test_transcription_retry.py -v`; run the frontend test.

Expected: route/method missing.

- [ ] **Step 3: Implement retry and status handling**

Backend: `retry_transcription` verifies ownership, requires `status == "failed"`, calls `reset_for_retry`, and enqueues immediately.

Frontend: add `retryTranscription`. In `SessionIngestion`, treat `queued`, `submitting`, and `provider_processing` as in-progress when deciding whether to resume polling. Keep the failed-transcription ID in state and render a Retry button.

- [ ] **Step 4: Run tests and build**

Run: `pytest tests/test_transcription_retry.py -v`; `cd frontend_next && npm run build`.

Expected: all pass; build succeeds.

- [ ] **Step 5: Commit**

```bash
git add app/services/session_service.py app/api/routes/sessions.py frontend_next/lib/types/api.ts frontend_next/lib/api/transcribe.ts frontend_next/app/components/session/SessionIngestion.tsx tests/test_transcription_retry.py frontend_next/tests/transcribe-retry.test.cjs
git commit -m "feat(transcription): add retry endpoint and delayed-polling statuses"
```

---

### Task 7: Reaper and failure logging

**Files:**
- Modify: `app/api/routes/internal_tasks.py`
- Modify: `app/services/transcription_job_service.py`
- Modify: `app/repositories/artifact_repository.py`
- Test: `tests/test_internal_tasks.py`

**Interfaces:**
- Consumes: `list_due_polls`, `list_stale_submissions`, `list_stale_queued` (Task 1), `build_transcription_queue` (Task 4).
- Produces:
  - `POST /internal/tasks/reap` → `{"due_polls": int, "stale_submissions": int, "stale_queued": int}`
  - Job logs `event=transcription_failed` on terminal failure and `event=transcription_retry` on a retryable failure.

- [ ] **Step 1: Write failing reaper tests**

```python
async def test_reaper_requeues_due_polls_and_stale_submissions(async_client, monkeypatch):
    # insert one provider_processing doc with next_poll_at in the past
    # insert one submitting doc with an expired lease
    # insert one completed doc
    resp = await async_client.post("/internal/tasks/reap")
    assert resp.status_code == 200
    assert resp.json()["due_polls"] == 1
    assert resp.json()["stale_submissions"] == 1
    # completed doc untouched


async def test_terminal_failure_logs_event(caplog):
    ...
    assert "transcription_failed" in caplog.text
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pytest tests/test_internal_tasks.py -v`

Expected: `404` for `/internal/tasks/reap`.

- [ ] **Step 3: Implement the reaper and logging**

Reaper:

- `due_polls = list_due_polls(now, batch)` → enqueue each with delay 0.
- `stale_submissions = list_stale_submissions(now, batch)` → `mark_queued` + enqueue 0.
- `stale_queued = list_stale_queued(now - grace, batch)` → enqueue 0.
- Return the three counts.
- Use `verify_internal_task`.

Log exactly one line per terminal failure and one per retry, with IDs and error class only:

```python
logger.error(
    "event=transcription_failed transcription_id=%s session_id=%s attempts=%s poll_attempts=%s error=%s",
    transcription_id, doc.get("session_id"), doc.get("attempts"), doc.get("poll_attempts"), type(exc).__name__,
)
```

Never include transcript text, audio bytes, client names, or provider response bodies.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pytest tests/test_internal_tasks.py -v`

Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add app/api/routes/internal_tasks.py app/services/transcription_job_service.py app/repositories/artifact_repository.py tests/test_internal_tasks.py
git commit -m "feat(transcription): reap due polls and log failures"
```

---

### Task 8: Signed direct-to-GCS upload backend

**Files:**
- Create: `app/services/gcs_service.py`
- Modify: `app/config.py`
- Modify: `app/services/session_service.py`
- Modify: `app/api/routes/sessions.py`
- Create: `deploy/gcs-cors.json`
- Test: `tests/test_audio_upload_url.py`

**Interfaces:**
- Consumes: `SessionService` (Task 5), queue (Task 4).
- Produces:
  - `ALLOWED_AUDIO_CONTENT_TYPES: set[str]`
  - `generate_signed_put_url(gs_uri: str, content_type: str, expires_seconds: int) -> str`
  - `get_object_metadata(gs_uri: str) -> dict | None`
  - `SessionService.create_audio_upload_url(session_id: str, filename: str, content_type: str, size_bytes: int) -> dict`
  - `SessionService.finalize_audio_upload(session_id: str, transcription_id: str) -> dict`
  - `POST /sessions/{session_id}/audio-upload-url` → `{"upload_url", "gs_uri", "transcription_id", "expires_at"}`
  - `POST /sessions/{session_id}/transcriptions/{transcription_id}/finalize` → `202`
  - Returns `501` when `settings.audio_direct_upload_enabled` is `false`.

- [ ] **Step 1: Write failing upload-URL tests**

```python
async def test_upload_url_rejects_oversize(async_client):
    resp = await async_client.post(
        f"/sessions/{sid}/audio-upload-url",
        json={"filename": "a.mp3", "content_type": "audio/mpeg", "size_bytes": 10**10},
    )
    assert resp.status_code == 400


async def test_upload_url_is_owner_scoped(async_client):
    resp = await async_client.post(
        f"/sessions/{other_sid}/audio-upload-url",
        json={"filename": "a.mp3", "content_type": "audio/mpeg", "size_bytes": 1000},
    )
    assert resp.status_code == 404


async def test_finalize_rejects_missing_object_and_enqueues(async_client, monkeypatch):
    # monkeypatch get_object_metadata -> None -> 400
    # monkeypatch get_object_metadata -> {"size": 1000, "content_type": "audio/mpeg"} -> 202 and queue called
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pytest tests/test_audio_upload_url.py -v`

Expected: `404` for the new routes.

- [ ] **Step 3: Implement GCS helpers and the two endpoints**

`gcs_service.py` uses `google.cloud.storage.Client`. For signing on Cloud Run:

```python
credentials, _ = google.auth.default()
credentials.refresh(google.auth.transport.requests.Request())
signing_email = (
    settings.gcs_signing_service_account_email
    or getattr(credentials, "service_account_email", None)
)
return blob.generate_signed_url(
    version="v4",
    expiration=datetime.timedelta(seconds=expires_seconds),
    method="PUT",
    content_type=content_type,
    credentials=credentials,
    service_account_email=signing_email,
    access_token=credentials.token,
)
```

`create_audio_upload_url` validates ownership, content type, and size; creates the transcription with `status="pending"`; returns the signed URL. Sanitize the filename with `re.sub(r"[^A-Za-z0-9._-]", "_", filename)`.

`finalize_audio_upload` verifies the transcription belongs to the session, checks `get_object_metadata`, validates size/type, calls `session_repo.update_audio_path`, `mark_queued`, and `queue.enqueue`.

Create `deploy/gcs-cors.json`:

```json
[
  {
    "origin": ["https://app.example.com", "http://localhost:3000"],
    "method": ["PUT", "GET", "HEAD"],
    "responseHeader": ["Content-Type", "x-goog-content-length-range"],
    "maxAgeSeconds": 3600
  }
]
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pytest tests/test_audio_upload_url.py -v`

Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add app/services/gcs_service.py app/config.py app/services/session_service.py app/api/routes/sessions.py deploy/gcs-cors.json tests/test_audio_upload_url.py
git commit -m "feat(transcription): add signed direct-to-GCS uploads"
```

---

### Task 9: Frontend direct upload and progress

**Files:**
- Modify: `frontend_next/lib/types/api.ts`
- Modify: `frontend_next/lib/api/transcribe.ts`
- Modify: `frontend_next/app/components/session/SessionIngestion.tsx`
- Test: `frontend_next/tests/transcribe-upload.test.cjs`

**Interfaces:**
- Consumes: backend endpoints from Task 8.
- Produces:
  - `transcribeService.createAudioUploadUrl(sessionId, file): Promise<AudioUploadUrlResponse>`
  - `transcribeService.putFileToGcs(uploadUrl, file, onProgress?): Promise<void>`
  - `transcribeService.finalizeAudioUpload(sessionId, transcriptionId): Promise<FinalizeUploadResponse>`
  - `FinalizeUploadResponse` includes `provider` and `transcription_status`.
  - `uploadSessionAudio` tries direct upload; on `DirectUploadUnavailableError` it falls back to multipart.
  - `SessionIngestion` displays upload progress and a retry button.

- [ ] **Step 1: Write failing frontend tests**

```javascript
test('createAudioUploadUrl posts file metadata', async () => {
  global.window = { localStorage: { getItem: () => 'test-token' } };
  global.fetch = async (url, options) => {
    assert.equal(url, 'http://127.0.0.1:8001/sessions/s1/audio-upload-url');
    assert.deepEqual(JSON.parse(options.body), {
      filename: 'a.mp3', content_type: 'audio/mpeg', size_bytes: 3
    });
    return Response.json({ upload_url: 'https://gcs/put', transcription_id: 't1', gs_uri: 'gs://b/a.mp3' });
  };
  const res = await transcribeService.createAudioUploadUrl('s1', new File(['abc'], 'a.mp3', { type: 'audio/mpeg' }));
  assert.equal(res.transcription_id, 't1');
});

test('uploadSessionAudio falls back to multipart on 501', async () => { ... });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd frontend_next && npm run test:conceptualization` (extend the script or add `test:transcription`).

Expected: missing methods.

- [ ] **Step 3: Implement the direct upload path**

Add the types. Implement `createAudioUploadUrl` and `finalizeAudioUpload` with `fetchClient`, and `putFileToGcs` with `XMLHttpRequest` for progress. `uploadSessionAudio`:

```typescript
try {
  const { upload_url, transcription_id, gs_uri } = await this.createAudioUploadUrl(sessionId, file);
  await this.putFileToGcs(upload_url, file, onProgress);
  const done = await this.finalizeAudioUpload(sessionId, transcription_id);
  return {
    status: 'accepted', session_id: sessionId, transcription_id,
    audio_path: gs_uri, provider: done.provider,
    transcription_status: done.transcription_status,
  };
} catch (e) {
  if (e instanceof DirectUploadUnavailableError) return this.uploadSessionAudioMultipart(sessionId, file);
  throw e;
}
```

In `SessionIngestion`, add upload progress and the failed-transcription retry state.

- [ ] **Step 4: Run tests and build**

Run: `cd frontend_next && npm run build && npm run test:conceptualization`

Expected: build passes; tests pass.

- [ ] **Step 5: Commit**

```bash
git add frontend_next/lib/types/api.ts frontend_next/lib/api/transcribe.ts frontend_next/app/components/session/SessionIngestion.tsx frontend_next/tests/transcribe-upload.test.cjs
git commit -m "feat(transcription): direct-to-GCS upload with fallback and retry UI"
```

---

### Task 10: Deployment, IAM, and end-to-end verification

**Files:**
- Modify: `cloudbuild.yaml`
- Create: `deploy/transcription-pipeline-runbook.md`
- Test: manual verification checklist

**Interfaces:**
- Consumes: all previous tasks.
- Produces: a repeatable Cloud Run deployment with Cloud Tasks, Cloud Scheduler, GCS CORS, and an alert.

- [ ] **Step 1: Update `cloudbuild.yaml`**

Keep `--timeout=1800`. Add a post-deploy step:

```bash
SERVICE_URL=$(gcloud run services describe empathy-backend --region asia-south1 --format='value(status.url)')
gcloud run services update empathy-backend --region asia-south1 \
  --update-env-vars CLOUD_TASKS_WORKER_URL=$SERVICE_URL/internal/tasks/transcribe,CLOUD_TASKS_AUDIENCE=$SERVICE_URL
```

Do not put secrets in `cloudbuild.yaml`; use Secret Manager or trigger-time env vars.

- [ ] **Step 2: Write the runbook with exact setup commands**

Create `deploy/transcription-pipeline-runbook.md` covering:

```bash
# Queue
gcloud tasks queues create transcription-jobs --location=asia-south1 \
  --max-attempts=5 --min-backoff=10s --max-backoff=300s --max-doublings=3

# Invoker identity for Cloud Tasks and Scheduler
gcloud iam service-accounts create empathy-task-invoker --display-name="Cloud Tasks invoker"
gcloud run services add-iam-policy-binding empathy-backend --region=asia-south1 \
  --member="serviceAccount:empathy-task-invoker@$PROJECT_ID.iam.gserviceaccount.com" \
  --role="roles/run.invoker"

# Runtime identity: enqueue + sign URLs
gcloud projects add-iam-policy-binding $PROJECT_ID \
  --member="serviceAccount:$RUNTIME_SA" --role="roles/cloudtasks.enqueuer"
gcloud iam service-accounts add-iam-policy-binding $RUNTIME_SA \
  --member="serviceAccount:$RUNTIME_SA" --role="roles/iam.serviceAccountTokenCreator"

# GCS CORS
gcloud storage buckets update gs://empathy-audio-uploads-project-8ce44e60-1ef1-431b-b4f \
  --cors-file=deploy/gcs-cors.json

# Reaper every 2 minutes
gcloud scheduler jobs create http transcription-reaper --location=asia-south1 \
  --schedule="*/2 * * * *" \
  --uri="$SERVICE_URL/internal/tasks/reap" --http-method=POST \
  --oidc-service-account-email=empathy-task-invoker@$PROJECT_ID.iam.gserviceaccount.com \
  --oidc-token-audience="$SERVICE_URL"

# Failure metric
gcloud logging metrics create transcription_failed \
  --log-filter='textPayload:"event=transcription_failed"'
```

Then create a Cloud Monitoring alert policy on `logging/user/transcription_failed` with threshold `> 0` and the team notification channel.

- [ ] **Step 3: Run the local end-to-end check**

```bash
TRANSCRIPTION_PROVIDER=fake CLOUD_TASKS_ENABLED=false TRANSCRIPTION_POLL_INTERVAL_SECONDS=2 \
  uvicorn app.main:app --reload --port 8001
```

Create a client, create a session, upload a short audio file, watch it move `queued` → `submitting` → `provider_processing` → `completed`, then run `documentation` and confirm an artifact is created.

- [ ] **Step 4: Run the cloud end-to-end check**

Deploy, upload a short file, and verify:

- The upload URL returns a signed URL and the browser PUT succeeds.
- The transcription becomes `queued` → `submitting` → `provider_processing` → `completed`.
- Cloud Tasks shows the submit task and the delayed poll tasks.
- Forcing `TRANSCRIPTION_PROVIDER=fake_fail` produces `failed`; the retry endpoint starts a new attempt.
- Killing the worker mid-poll (or deleting a poll task) is recovered by the reaper within ~2 minutes.

- [ ] **Step 5: Run all tests and commit**

```bash
pytest
cd frontend_next && npm run build && npm run lint
git add cloudbuild.yaml deploy/transcription-pipeline-runbook.md
git commit -m "chore(deploy): wire delayed polling, GCS CORS, and transcription alerts"
```

---

## Rollout Order

1. **Tasks 1–5** ship delayed polling with the existing multipart upload. This is behavior-compatible and fixes silent job loss.
2. **Tasks 6–7** add retry and the reaper. Set `TRANSCRIPTION_PROVIDER=fake_fail` in staging to verify the retry path.
3. **Tasks 8–9** add direct-to-GCS. Keep `AUDIO_DIRECT_UPLOAD_ENABLED=false` until the staging upload test passes, then enable it.
4. **Task 10** configures the queue, scheduler, CORS, and alert before the first real user.

## Cost Note

Delayed polling changes the Cloud Run cost from roughly 15 minutes per Session to roughly 60–75 seconds (submit + a handful of short polls + fetch). At 1 vCPU and 300 Sessions/month, that is under the free tier; the only new line is Cloud Tasks, which is also free at this volume. The dominant cost remains Sarvam per audio hour. This is why delayed polling was chosen over both the blocking worker and the webhook: it is nearly as cheap as the webhook and avoids a public callback endpoint.

## Rollback

- Set `AUDIO_DIRECT_UPLOAD_ENABLED=false` to return the frontend to multipart uploads.
- Set `CLOUD_TASKS_ENABLED=false` to run jobs in-process again (local/dev fallback; not recommended in production).
- The queue, scheduler, and CORS changes are additive; they do not need to be reverted for a code rollback.
