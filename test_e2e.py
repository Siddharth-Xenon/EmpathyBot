"""End-to-end test: create session -> upload audio -> verify transcription."""

import httpx

BASE = "http://127.0.0.1:8003"

# Step 1: Create session
print("=" * 60)
print("STEP 1: Creating session...")
r = httpx.post(
    BASE + "/sessions/", json={"client_name": "E2E Test", "notes": "Parser fix test"}
)
print(f"  Status: {r.status_code}")
data = r.json()
session_id = data["session"]["_id"]
print(f"  Session ID: {session_id}")

# Step 2: Upload audio and transcribe
print("\n" + "=" * 60)
print("STEP 2: Uploading sample_conversation.mp3...")
with open("uploads/sample_conversation.mp3", "rb") as f:
    r = httpx.post(
        f"{BASE}/sessions/{session_id}/upload-audio",
        files={"file": ("sample_conversation.mp3", f, "audio/mpeg")},
        timeout=120.0,
    )
print(f"  Status: {r.status_code}")
data = r.json()
if r.status_code == 200:
    transcript = data.get("transcript", [])
    print(f"  Provider: {data.get('provider')}")
    print(f"  Transcript entries: {len(transcript)}")
    for entry in transcript:
        speaker = entry.get("speaker", "?")
        text = entry.get("text", "")
        print(f"    [{speaker}]: {text}")
else:
    print(f"  Error: {data}")

# Step 3: Fetch transcript via GET
print("\n" + "=" * 60)
print("STEP 3: GET /transcript...")
r = httpx.get(f"{BASE}/sessions/{session_id}/transcript", timeout=10.0)
print(f"  Status: {r.status_code}")
t = r.json().get("transcription", {})
print(f"  Stored entries: {len(t.get('transcript', []))}")
print(f"  DB status: {t.get('status')}")

# Step 4: Session status
print("\n" + "=" * 60)
print("STEP 4: Session status...")
r = httpx.get(f"{BASE}/sessions/{session_id}", timeout=10.0)
s = r.json().get("session", {})
print(f"  Status: {s.get('status')}")
print(f"  Audio: {s.get('audio_file_path')}")
print("\nDone!")
