# Task 7: Transcript Inline Editing

Allow therapists to click on a transcript segment, edit the text inline, and persist the corrected text to MongoDB.

**Full-stack feature** — 4 layers: repository → service → route → frontend.

---

## Proposed Changes

### 1. Repository Layer

**File:** `app/repositories/artifact_repository.py` — `TranscriptionRepository`

Add `update_segment_text()` using MongoDB positional `$` operator:

```python
async def update_segment_text(
    self, session_id: str, segment_id: str, new_text: str
) -> bool:
    result = await self.collection.update_one(
        {"session_id": session_id, "transcript.id": segment_id},
        {"$set": {"transcript.$.text": new_text}},
    )
    return result.modified_count > 0
```

---

### 2. Service Layer

**File:** `app/services/session_service.py` — `SessionService`

Add `update_transcript_segment()`:

```python
async def update_transcript_segment(
    self, session_id: str, segment_id: str, text: str
) -> bool:
    updated = await self.transcription_repo.update_segment_text(
        session_id, segment_id, text
    )
    if not updated:
        raise ValueError(
            f"Segment {segment_id} not found in session {session_id}"
        )
    return True
```

---

### 3. Route Layer

**File:** `app/api/routes/sessions.py`

Add `PATCH /sessions/{session_id}/transcript/segments/{segment_id}`:

```python
from pydantic import BaseModel

class SegmentTextUpdate(BaseModel):
    text: str

@router.patch(
    "/{session_id}/transcript/segments/{segment_id}",
    summary="Update transcript segment text",
)
async def update_segment(
    session_id: str, segment_id: str, data: SegmentTextUpdate,
):
    service = await _get_service()
    try:
        await service.update_transcript_segment(session_id, segment_id, data.text)
        return {"status": "success"}
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
```

---

### 4. Frontend — API Client

**File:** `frontend_next/lib/api/sessions.ts`

Add `updateTranscriptSegment()`:

```typescript
async updateTranscriptSegment(
    sessionId: string, segmentId: string, text: string
): Promise<{ status: string }> {
    return fetchClient<{ status: string }>(
        `/sessions/${sessionId}/transcript/segments/${encodeURIComponent(segmentId)}`,
        { method: 'PATCH', body: JSON.stringify({ text }) }
    );
},
```

---

### 5. Frontend — Inline Edit UI

**File:** `frontend_next/app/session/page.tsx`

**`SessionDetailInner`:**
- Add `handleSegmentEdit(segmentId, newText)` — calls API + optimistically updates `transcription` state
- Pass as `onEditSegment` prop to `TranscriptView`

**`TranscriptView`:**
- Accept `onEditSegment?: (segmentId: string, newText: string) => void`
- Local state: `editingSegmentId`
- Click segment text → switch to `<textarea>`
- Blur / Enter → save via `onEditSegment`, clear editing state
- Escape → cancel edit (restore original text)

---

## Verification

```bash
cd frontend_next && npm run build   # zero errors
```

**Manual browser test:**
1. Click segment text → textarea appears
2. Edit text → blur → text updates in UI
3. Refresh page → edited text persisted
4. Press Escape → edit cancelled
5. No console errors
