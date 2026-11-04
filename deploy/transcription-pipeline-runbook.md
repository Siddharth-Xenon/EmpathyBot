# Transcription Pipeline Runbook

Deployment and verification procedure for the delayed-polling transcription
pipeline: Cloud Tasks → `/internal/tasks/transcribe` → Sarvam, plus the reaper
scheduled by Cloud Scheduler, direct-to-GCS uploads, and the failure alert.

Everything below assumes the repo root as the working directory and a shell
where `PROJECT_ID` etc. are exported. Commands marked **Console** are done in
the Google Cloud console because the equivalent `gcloud` command is awkward or
version-dependent.

> **Status:** the commands in this runbook were **not executed** while writing
> Task 10 — no cloud credentials were available. They are written from the
> application code at commit `0bcba49` and Google Cloud's documented interfaces.
> Run the checklist in a staging project first.

---

## 0. Values to fill in

Set these once per shell. The placeholders marked `<...>` are **not** known from
the repository and must be filled in by the operator.

```bash
export PROJECT_ID="<your-gcp-project-id>"          # gcloud config get-value project
export REGION="asia-south1"
export SERVICE="empathy-backend"
export BUCKET="empathy-audio-uploads-project-8ce44e60-1ef1-431b-b4f"  # GCS_BUCKET_NAME
export QUEUE="transcription-jobs"
export INVOKER_SA="empathy-task-invoker@${PROJECT_ID}.iam.gserviceaccount.com"

# Runtime identity of the Cloud Run service. Empty output means the default
# Compute Engine service account is in use.
export RUNTIME_SA="$(gcloud run services describe "$SERVICE" \
  --region="$REGION" --format='value(spec.template.spec.serviceAccountName)')"
if [ -z "$RUNTIME_SA" ]; then
  export RUNTIME_SA="$(gcloud projects describe "$PROJECT_ID" \
    --format='value(projectNumber)')-compute@developer.gserviceaccount.com"
fi
echo "Runtime service account: $RUNTIME_SA"

# Assigned by Cloud Run; used by Scheduler and by the OIDC audience.
export SERVICE_URL="$(gcloud run services describe "$SERVICE" \
  --region="$REGION" --format='value(status.url)')"
echo "Service URL: $SERVICE_URL"

# The deployed frontend origin (no trailing slash). Fill in after the frontend
# is deployed — do NOT guess it. Example: https://empathy.yourdomain.com
export FRONTEND_ORIGIN="<https://your-deployed-frontend-origin>"
```

`GCS_SIGNING_SERVICE_ACCOUNT_EMAIL` (see §3) is optional and defaults to the
runtime credential's service-account email.

---

## 1. Cloud Tasks queue

Create the queue once per project/region:

```bash
gcloud tasks queues create "$QUEUE" \
  --location="$REGION" \
  --max-attempts=5 \
  --min-backoff=10s \
  --max-backoff=300s \
  --max-doublings=3
```

Verify:

```bash
gcloud tasks queues describe "$QUEUE" --location="$REGION" \
  --format='yaml(name,state,retryConfig)'
```

Expected: `state: RUNNING`, `maxAttempts: 5`, `minBackoff: 10s`,
`maxBackoff: 300s`, `maxDoublings: 3`.

Notes:

- Queue retries only cover transport/handler failures (the worker returns
  `503` when `advance()` raises). Job-level retries are separate: the job
  service reschedules itself with its own backoff
  (`TRANSCRIPTION_SUBMIT_MAX_ATTEMPTS`, default 3, and
  `TRANSCRIPTION_MAX_POLL_ATTEMPTS`, default 30).
- If the queue already exists, change retry settings with
  `gcloud tasks queues update "$QUEUE" --location="$REGION" ...` (same flags).

---

## 2. Invoker identity for Cloud Tasks and Cloud Scheduler

Cloud Tasks and Cloud Scheduler both need a service account that can call the
Cloud Run service. Create one dedicated identity:

```bash
gcloud iam service-accounts create empathy-task-invoker \
  --display-name="Cloud Tasks invoker"

gcloud run services add-iam-policy-binding "$SERVICE" \
  --region="$REGION" \
  --member="serviceAccount:${INVOKER_SA}" \
  --role="roles/run.invoker"
```

`roles/run.invoker` must be on the **Cloud Run service**, not just the project,
so the invoker can reach `/internal/tasks/transcribe` and
`/internal/tasks/reap`. The app verifies the OIDC token's `email` claim against
`CLOUD_TASKS_SERVICE_ACCOUNT_EMAIL`, so use this same account for both Cloud
Tasks and Scheduler.

Verify:

```bash
gcloud run services get-iam-policy "$SERVICE" --region="$REGION" \
  --format='yaml(bindings)' | grep -A2 empathy-task-invoker
```

---

## 3. Runtime service-account permissions

The Cloud Run runtime identity needs three grants.

### 3.1 Enqueue Cloud Tasks

```bash
gcloud projects add-iam-policy-binding "$PROJECT_ID" \
  --member="serviceAccount:${RUNTIME_SA}" \
  --role="roles/cloudtasks.enqueuer"
```

This lets the service call `cloudtasks.googleapis.com/v2/.../tasks` to submit
the initial job and the delayed poll tasks.

### 3.2 Read/write audio objects

```bash
gcloud storage buckets add-iam-policy-binding "gs://${BUCKET}" \
  --member="serviceAccount:${RUNTIME_SA}" \
  --role="roles/storage.objectAdmin"
```

Needed for: multipart fallback uploads (`upload-audio`), reading object
metadata at finalize (`get_object_metadata`), and the browser's direct PUT to
the object path. Scope this to the audio bucket, not the project.

### 3.3 Sign V4 upload URLs (IAM `signBlob`)

```bash
gcloud iam service-accounts add-iam-policy-binding "$RUNTIME_SA" \
  --member="serviceAccount:${RUNTIME_SA}" \
  --role="roles/iam.serviceAccountTokenCreator"
```

Cloud Run gives the runtime service account no downloadable private key, so
`gcs_service.generate_signed_put_url()` signs the V4 URL remotely through IAM
`signBlob`, using the ambient access token. `roles/iam.serviceAccountTokenCreator`
on the signing identity grants `iam.serviceAccounts.signBlob`.

**About `GCS_SIGNING_SERVICE_ACCOUNT_EMAIL`:** the backend chooses the signing
identity as:

1. `GCS_SIGNING_SERVICE_ACCOUNT_EMAIL`, when set; otherwise
2. the ambient credential's `service_account_email` (for the Cloud Run runtime
   service account, this is `$RUNTIME_SA`).

The second branch is why the grant above is on the runtime SA itself. Set
`GCS_SIGNING_SERVICE_ACCOUNT_EMAIL` explicitly only when signing should be
delegated to a different account (for example, a shared signing SA). In that
case the runtime SA must be granted `roles/iam.serviceAccountTokenCreator` on
the **signing** SA, not on itself:

```bash
# Only when using a separate signing identity:
gcloud iam service-accounts add-iam-policy-binding "<signing-sa>@${PROJECT_ID}.iam.gserviceaccount.com" \
  --member="serviceAccount:${RUNTIME_SA}" \
  --role="roles/iam.serviceAccountTokenCreator"
```

Verify the runtime identity can sign:

```bash
gcloud iam service-accounts get-iam-policy "$RUNTIME_SA" \
  --format='yaml(bindings)' | grep -B2 serviceAccountTokenCreator
```

---

## 4. Cloud Run environment variables

The service reads these from `app/config.py`. Set all non-secret values in one
update (secrets stay in Secret Manager and are wired with `--set-secrets` by the
existing deploy configuration):

```bash
export TRANSCRIPTION_ENV="CLOUD_TASKS_ENABLED=true,CLOUD_TASKS_PROJECT=${PROJECT_ID},CLOUD_TASKS_LOCATION=${REGION},CLOUD_TASKS_QUEUE=${QUEUE},CLOUD_TASKS_SERVICE_ACCOUNT_EMAIL=${INVOKER_SA},AUDIO_DIRECT_UPLOAD_ENABLED=false,TRANSCRIPTION_PROVIDER=sarvam"

gcloud run services update "$SERVICE" \
  --region="$REGION" \
  --update-env-vars="$TRANSCRIPTION_ENV"
```

`CLOUD_TASKS_WORKER_URL` and `CLOUD_TASKS_AUDIENCE` are set automatically by the
post-deploy step in `cloudbuild.yaml`. If you deploy outside Cloud Build, set
them manually after each deploy:

```bash
gcloud run services update "$SERVICE" \
  --region="$REGION" \
  --update-env-vars="CLOUD_TASKS_WORKER_URL=${SERVICE_URL}/internal/tasks/transcribe,CLOUD_TASKS_AUDIENCE=${SERVICE_URL}"
```

Full variable reference:

| Variable | Value | Purpose |
|---|---|---|
| `CLOUD_TASKS_ENABLED` | `true` | Use the Cloud Tasks queue. `false` runs the in-process local queue. |
| `CLOUD_TASKS_PROJECT` | `$PROJECT_ID` | Project that owns the queue. |
| `CLOUD_TASKS_LOCATION` | `asia-south1` | Queue region. |
| `CLOUD_TASKS_QUEUE` | `transcription-jobs` | Queue name. |
| `CLOUD_TASKS_WORKER_URL` | `$SERVICE_URL/internal/tasks/transcribe` | Task target. Set by `cloudbuild.yaml`. |
| `CLOUD_TASKS_SERVICE_ACCOUNT_EMAIL` | `$INVOKER_SA` | Expected OIDC `email` claim; tasks request this identity. |
| `CLOUD_TASKS_AUDIENCE` | `$SERVICE_URL` | Expected OIDC audience. Must exactly equal the URL the task calls. |
| `AUDIO_DIRECT_UPLOAD_ENABLED` | `false` initially | Enables `POST /sessions/{id}/audio-upload-url` and finalize. Enable after staging verification (§9). |
| `TRANSCRIPTION_PROVIDER` | `sarvam` | Active provider (`fake` / `fake_fail` only in staging tests). |
| `GCS_SIGNING_SERVICE_ACCOUNT_EMAIL` | optional | Signing identity for V4 URLs; defaults to `$RUNTIME_SA`. |

Verify:

```bash
gcloud run services describe "$SERVICE" --region="$REGION" \
  --format='value(spec.template.spec.containers[0].env)' | tr ',' '\n' | grep -E 'CLOUD_TASKS|AUDIO_DIRECT|TRANSCRIPTION_PROVIDER'
```

`CLOUD_TASKS_WORKER_URL` must start with the service URL and end in
`/internal/tasks/transcribe`; `CLOUD_TASKS_AUDIENCE` must be the same URL
without the path. A mismatch makes every task return `401 Invalid OIDC token`.

---

## 5. GCS CORS for direct uploads

`deploy/gcs-cors.json` ships with a placeholder origin
(`https://app.example.com`) plus `http://localhost:3000`.

1. Edit `deploy/gcs-cors.json` and replace `https://app.example.com` with the
   deployed frontend origin (`$FRONTEND_ORIGIN`, no trailing slash). Keep the
   localhost entry only if you need local development against this bucket.
2. Apply:

```bash
gcloud storage buckets update "gs://${BUCKET}" \
  --cors-file=deploy/gcs-cors.json
```

3. Verify the stored config:

```bash
gcloud storage buckets describe "gs://${BUCKET}" \
  --format='default(cors_config)'
```

Expected: `origin` contains the frontend origin, `method` contains `PUT`,
`GET`, `HEAD`, and `responseHeader` contains both `Content-Type` and
`x-goog-content-length-range`.

### Why `x-goog-content-length-range` is required

The backend signs the client's declared size into
`x-goog-content-length-range: 0,<size_bytes>` as part of the V4 signature. Two
different failures follow if it is missing:

- **CORS preflight fails** when `x-goog-content-length-range` is missing from
  `responseHeader` — the browser blocks the PUT before it is sent.
- **`SignatureDoesNotMatch` (403)** when the browser PUT omits the header or
  sends a different value — GCS rejects the request because the signed header
  is absent from the actual request.

### Preflight check

Obtain a signed upload URL from staging (via
`POST /sessions/{session_id}/audio-upload-url`) and run:

```bash
curl -i -X OPTIONS "$SIGNED_UPLOAD_URL" \
  -H "Origin: $FRONTEND_ORIGIN" \
  -H "Access-Control-Request-Method: PUT" \
  -H "Access-Control-Request-Headers: content-type,x-goog-content-length-range"
```

Expected response headers:

```
Access-Control-Allow-Origin: <frontend origin>
Access-Control-Allow-Methods: PUT
Access-Control-Allow-Headers: Content-Type, x-goog-content-length-range
```

Then perform the actual PUT exactly as the browser does:

```bash
curl -i -X PUT "$SIGNED_UPLOAD_URL" \
  -H "Content-Type: audio/wav" \
  -H "x-goog-content-length-range: 0,$(stat -c%s short.wav 2>/dev/null || wc -c < short.wav)" \
  --data-binary @short.wav
```

Expected: `200`. A `403 SignatureDoesNotMatch` means the headers or size do not
match the signature; a `403 CORS`/preflight failure means the bucket CORS
config is wrong. (`stat -c%s` is GNU; on macOS use `stat -f%z short.wav`; on
Git Bash use `wc -c < short.wav`.)

---

## 6. Reaper: Cloud Scheduler every 2 minutes

```bash
gcloud scheduler jobs create http transcription-reaper \
  --location="$REGION" \
  --schedule="*/2 * * * *" \
  --time-zone="UTC" \
  --uri="${SERVICE_URL}/internal/tasks/reap" \
  --http-method=POST \
  --oidc-service-account-email="$INVOKER_SA" \
  --oidc-token-audience="$SERVICE_URL"
```

Notes:

- The `--schedule` value must stay quoted, otherwise the shell expands `*`.
- `--oidc-token-audience` must equal `CLOUD_TASKS_AUDIENCE` (the service URL).
- If the job already exists, apply the same settings with
  `gcloud scheduler jobs update http transcription-reaper --location="$REGION" ...`.

Verify:

```bash
gcloud scheduler jobs describe transcription-reaper --location="$REGION" \
  --format='yaml(schedule,httpTarget.uri,httpTarget.oidcToken)'

# Force one run now and look for the reaper log line:
gcloud scheduler jobs run transcription-reaper --location="$REGION"
gcloud logging read \
  'resource.type="cloud_run_revision" AND textPayload:"event=transcription_reap"' \
  --limit=5 --format='value(timestamp,textPayload)'
```

Expected: `state: ENABLED`, the URI ends in `/internal/tasks/reap`, and a fresh
`event=transcription_reap due_polls=... stale_submissions=... stale_queued=...`
log line after the manual run. Reaper recovery timing:

- **due polls** (`next_poll_at <= now`) are re-enqueued on the next run
  (≤ 2 minutes),
- **stale submissions / stale queued** wait for
  `TRANSCRIPTION_REAPER_GRACE_SECONDS` (default 600 s) before recovery.

---

## 7. Failure metric and alert

### 7.1 Log-based metric

```bash
gcloud logging metrics create transcription_failed \
  --description="Transcription jobs that reached the terminal failed state" \
  --log-filter='textPayload:"event=transcription_failed"'
```

Verify:

```bash
gcloud logging metrics describe transcription_failed \
  --format='yaml(filter)'
```

The job service emits this line only for terminal failures (submit retries
exhausted, provider failure, or poll timeout), not for ordinary retries
(`event=transcription_retry`).

### 7.2 Notification channel

**Console:** Monitoring → Alerting → **Notification channels** → Add new →
Email (or Slack/PagerDuty), then note the channel ID.

Or via CLI:

```bash
gcloud beta monitoring channels create \
  --display-name="Transcription alerts" \
  --type=email \
  --channel-labels=email_address=<oncall-team-address>

gcloud beta monitoring channels list --format='value(name,displayName)'
```

### 7.3 Alert policy (threshold > 0)

**Console (recommended):**

1. Monitoring → Alerting → **Create policy**.
2. Metric: search for `transcription_failed` and select the log-based metric
   `logging/user/transcription_failed` (resource type `Cloud Run Revision`).
3. Condition: **Threshold**, **is above**, `0`, for **1 minute**; if offered,
   choose "Any time series violates". This fires on any terminal failure.
4. Notification: select the channel created in §7.2.
5. Name it `Transcription failures`, set severity (e.g. Warning), then save.

Optional CLI equivalent — save the policy JSON below to
`/tmp/transcription-failed-alert.json`, substitute the project and channel,
and create it:

```json
{
  "displayName": "Transcription failures",
  "combiner": "OR",
  "conditions": [
    {
      "displayName": "transcription_failed log entries > 0",
      "conditionThreshold": {
        "filter": "metric.type=\"logging.googleapis.com/user/transcription_failed\" AND resource.type=\"cloud_run_revision\"",
        "comparison": "COMPARISON_GT",
        "thresholdValue": 0,
        "duration": "0s",
        "trigger": { "count": 1 },
        "aggregations": [
          { "alignmentPeriod": "300s", "perSeriesAligner": "ALIGN_RATE" }
        ]
      }
    }
  ],
  "notificationChannels": ["projects/PROJECT_ID/notificationChannels/CHANNEL_ID"],
  "alertStrategy": { "autoClose": "1800s" }
}
```

```bash
export CHANNEL_ID="<notification-channel-id>"
sed -e "s|PROJECT_ID|${PROJECT_ID}|g" -e "s|CHANNEL_ID|${CHANNEL_ID}|g" \
  /tmp/transcription-failed-alert.json > /tmp/transcription-failed-alert.rendered.json
gcloud alpha monitoring policies create \
  --policy-from-file=/tmp/transcription-failed-alert.rendered.json
```

Verify the metric produces data after the first failure (§10.6) in
Monitoring → Metrics Explorer (`logging/user/transcription_failed`), then use
"Test notification" on the policy or wait for the real failure test.

---

## 8. Local end-to-end check

This exercises the same job code with an in-process queue and a fake provider.
No Cloud Tasks, Sarvam, or Cloud Scheduler is involved.

Prerequisites:

- MongoDB reachable via `MONGO_DB_CONN_STR` in `.env`.
- Google Cloud Storage credentials (`gcloud auth application-default login`) —
  `POST /sessions/{id}/upload-audio` still uploads to the real bucket before
  the fake provider runs.
- `GEMINI_API_KEY` for the final `documentation` step (the fake provider only
  replaces transcription, not the LLM).

Start the server:

```bash
source venv/Scripts/activate
TRANSCRIPTION_PROVIDER=fake \
CLOUD_TASKS_ENABLED=false \
TRANSCRIPTION_POLL_INTERVAL_SECONDS=2 \
uvicorn app.main:app --reload --port 8001
```

In a second terminal (requires `curl` and `jq`):

```bash
API="http://127.0.0.1:8001"

# 1. Therapist token (register once; use /auth/login on later runs)
TOKEN=$(curl -s -X POST "$API/auth/register" \
  -H 'Content-Type: application/json' \
  -d '{"email":"e2e@example.com","password":"local-e2e-pass","name":"E2E Therapist"}' \
  | jq -r '.access_token')

# 2. Client and session
CLIENT_ID=$(curl -s -X POST "$API/clients/" \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"name":"E2E Client","phone":"0000000000"}' | jq -r '.id')

SESSION_ID=$(curl -s -X POST "$API/sessions/" \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d "{\"client_id\":\"${CLIENT_ID}\"}" | jq -r '.session.id')

# 3. Upload a short file (multipart path; direct upload stays disabled locally)
TID=$(curl -s -X POST "$API/sessions/${SESSION_ID}/upload-audio" \
  -H "Authorization: Bearer $TOKEN" \
  -F 'file=@short.wav;type=audio/wav' | jq -r '.transcription_id')

# 4. Watch queued -> submitting -> provider_processing -> completed
for i in $(seq 1 30); do
  STATUS=$(curl -s "$API/sessions/${SESSION_ID}/transcriptions/${TID}" \
    -H "Authorization: Bearer $TOKEN" | jq -r '.transcription.status')
  echo "$STATUS"
  [ "$STATUS" = "completed" ] || [ "$STATUS" = "failed" ] && break
  sleep 1
done

# 5. Generate clinical documentation and confirm an artifact exists
curl -s -X POST "$API/sessions/${SESSION_ID}/run-feature?feature=documentation" \
  -H "Authorization: Bearer $TOKEN" | jq '{status, artifact_id}'

curl -s "$API/sessions/${SESSION_ID}/artifacts?artifact_type=documentation" \
  -H "Authorization: Bearer $TOKEN" | jq '.artifacts | length'
```

Expected:

- Status transitions `queued` → `provider_processing` → `completed`.
  `submitting` is a short-lived lease state held only while the submit call
  runs, so a 1-second poll may never observe it.
- `run-feature?feature=documentation` returns `status: "success"` with an
  `artifact_id`.
- The artifacts count is at least 1.

Server-side log lines to confirm (`uvicorn` terminal):

```
event=transcription_task transcription_id=... outcome=poll_scheduled
event=transcription_task transcription_id=... outcome=completed
```

---

## 9. Cloud end-to-end checklist

Run in staging first. Use a short (< 10 s) audio file and a throwaway client.

### 9.1 Signed URL and browser PUT

1. Deploy with `AUDIO_DIRECT_UPLOAD_ENABLED=true` on **staging only**.
2. Log in to the staging frontend, create a client + session, and start an
   upload. In DevTools → Network, confirm:
   - `POST /api/sessions/{id}/audio-upload-url` returns
     `{upload_url, gs_uri, transcription_id, expires_at}` (not `501`).
   - The `PUT` to `storage.googleapis.com` (or `storage.cloud.google.com`) is
     `200`, with request headers `Content-Type: audio/*` and
     `x-goog-content-length-range: 0,<file.size>`.
   - `POST .../finalize` returns `202` with `transcription_status: "queued"`.
3. If the PUT fails, check §5 (CORS + signed header) before anything else.

### 9.2 Status progression

Poll `GET /sessions/{session_id}/transcriptions/{transcription_id}` (frontend
session screen does this) and confirm

```
queued → submitting (brief) → provider_processing → completed
```

and the session status becomes `transcribed`. On completion the transcript is
returned by `GET /sessions/{session_id}/transcript`.

### 9.3 Cloud Tasks executions

```bash
gcloud tasks list --queue="$QUEUE" --location="$REGION" --limit=50
gcloud tasks queues describe "$QUEUE" --location="$REGION" \
  --format='yaml(state,stats)'
```

Expected: the submit task and subsequent poll tasks appear for the queue; each
execution posts to `/internal/tasks/transcribe` with an OIDC token. Tasks are
deleted after a successful (204) handler, so a fast job may show no pending
tasks — also check Cloud Run logs:

```bash
gcloud logging read \
  'resource.type="cloud_run_revision" AND textPayload:"event=transcription_task"' \
  --limit=20 --format='value(timestamp,textPayload)'
```

### 9.4 Failure and retry path

Temporarily force provider failure on the **staging** service:

```bash
gcloud run services update "$SERVICE" --region="$REGION" \
  --update-env-vars=TRANSCRIPTION_PROVIDER=fake_fail
```

Upload another short file. Expected:

- Transcription reaches `failed` (provider reports failure on the first poll;
  the job service logs `event=transcription_failed`).
- `POST /sessions/{session_id}/transcriptions/{transcription_id}/retry` returns
  `202` and moves it back to `queued`; it fails again while `fake_fail` is set.

Revert:

```bash
gcloud run services update "$SERVICE" --region="$REGION" \
  --update-env-vars=TRANSCRIPTION_PROVIDER=sarvam
```

### 9.5 Reaper recovery

With a real job in `provider_processing`, delete one of its pending poll tasks:

```bash
TASK_NAME=$(gcloud tasks list --queue="$QUEUE" --location="$REGION" \
  --format='value(name)' | head -n 1)
gcloud tasks delete "$TASK_NAME" --queue="$QUEUE" --location="$REGION"
```

Do not retry the task manually. Within ~2 minutes the reaper (Cloud Scheduler)
should list the job as a due poll and enqueue a replacement; the transcription
then completes normally. Confirm with:

```bash
gcloud logging read \
  'resource.type="cloud_run_revision" AND textPayload:"event=transcription_reap"' \
  --limit=10 --format='value(timestamp,textPayload)'
```

and the transcription's final `completed` status.

### 9.6 Alert

After the `fake_fail` job in §9.4:

1. Logs Explorer shows
   `event=transcription_failed transcription_id=... session_id=... error=provider`.
2. Monitoring → Metrics Explorer shows a non-zero
   `logging/user/transcription_failed`.
3. The alert policy created in §7.3 transitions to **Firing** and the
   notification channel receives the alert (allow a few minutes for metric
   latency).

---

## 10. Rollout and rollback

Rollout order:

1. Deploy the code with `CLOUD_TASKS_ENABLED=true` and
   `AUDIO_DIRECT_UPLOAD_ENABLED=false`. Delayed polling with the existing
   multipart upload is behavior-compatible and fixes silent job loss.
2. Verify §9.2–§9.5 on the multipart path.
3. Enable direct upload **only after** the staging direct-upload test (§9.1)
   passes:

   ```bash
   gcloud run services update "$SERVICE" --region="$REGION" \
     --update-env-vars=AUDIO_DIRECT_UPLOAD_ENABLED=true
   ```

4. Repeat §9.1 in production with a real short recording.

Rollback:

- **Direct upload regression:** set `AUDIO_DIRECT_UPLOAD_ENABLED=false`. The
  `audio-upload-url` endpoint returns `501`; the frontend falls back to
  multipart automatically.
- **Cloud Tasks regression:** set `CLOUD_TASKS_ENABLED=false` to run jobs
  in-process again (local/dev fallback; not recommended in production, because
  the job loop lives in the request process and can be lost on scale-down).
- **Code rollback:** the queue, scheduler, IAM, CORS, and metric changes are
  additive and do not need to be reverted for an application rollback.

```bash
gcloud run services update "$SERVICE" --region="$REGION" \
  --update-env-vars=AUDIO_DIRECT_UPLOAD_ENABLED=false
gcloud run services update "$SERVICE" --region="$REGION" \
  --update-env-vars=CLOUD_TASKS_ENABLED=false
```

---

## 11. Not verified by this runbook / manual checks still required

No cloud credentials were available when this runbook was written. The
following are **documentation only** and must be executed and verified by an
operator in a staging project before production rollout:

- [ ] `cloudbuild.yaml` post-deploy step: confirm the build log shows
      `Setting CLOUD_TASKS_WORKER_URL to ...` and that the resulting revision
      has both env vars. Cloud Build substitution escaping (`$$`) is correct by
      inspection, but not executed here.
- [ ] Queue creation/retry settings (§1).
- [ ] IAM bindings (§2, §3) — including whether the service uses the default
      Compute Engine SA or a dedicated runtime SA.
- [ ] Cloud Run env var update and OIDC verification (§4).
- [ ] Production frontend origin is a placeholder; `deploy/gcs-cors.json` must
      be edited before applying, and the preflight must be re-checked (§5).
- [ ] Cloud Scheduler creation and a manual forced run (§6).
- [ ] Alert policy creation, notification channel delivery, and the actual
      firing test (§7, §9.6).
- [ ] Local E2E (§8) was not executed as part of Task 10; it requires MongoDB
      and GCS credentials and was verified separately by the existing test
      suite only.
- [ ] Cloud E2E checklist (§9) in its entirety.

Known gaps / caveats:

- The runbook assumes Cloud Run allows unauthenticated traffic for the
  public API; the internal endpoints are protected by OIDC token verification
  in the app (`CLOUD_TASKS_ENABLED=true`), not by Cloud Run IAM for end users.
- `roles/storage.objectAdmin` is broader than strictly required
  (`objectCreator` + `objectViewer` would cover the app); it matches the
  Task 10 brief and is scoped to the audio bucket.
- Rotating the invoker service account requires updating both
  `CLOUD_TASKS_SERVICE_ACCOUNT_EMAIL` and the Scheduler job's
  `--oidc-service-account-email`.
