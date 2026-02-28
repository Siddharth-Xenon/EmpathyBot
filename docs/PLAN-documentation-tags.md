# Project Plan: Documentation Source Tags
**Project:** EmpathySpace
**Agent:** `project-planner` / `frontend-specialist`
**Type:** WEB
**Task Slug:** `documentation-tags`

## Overview
The user wants to update the `frontend_next` documentation tab to display source tags for each claim in the Documentation artifact. These tags should show the text only when hovered, and clicking them should take the user to the transcription tab and seek to the exact `transcript_segment`.

## Socratic Gate Questions (RESOLVED)

1. **[Navigation & State Management]** (P0)
   - *Question:* When a user clicks a source tag, it should take them to the transcription tab and to the exact transcript segment. Should it also automatically start playing the audio from that segment's timestamp, or just scroll to and highlight the text?
   - *Decision:* Scroll & Highlight only.

2. **[Source Tag UI/UX]** (P1)
   - *Question:* For claims with multiple source lines, should we display a single combined tag indicating multiple sources (e.g., `"[2 sources]"`), or individual tags for each transcript segment ID (e.g., `"[1] [2]"` or `"[80954] [9fb33]"`?
   - *Decision:* Single combined tag (e.g., `[2 sources]`).

3. **[Hover Behavior]** (P2)
   - *Question:* When hovering over a source tag to see the text, should this be a custom floating UI component (a tooltip that doesn't shift the layout) or an inline expansion?
   - *Decision:* Custom floating tooltip/popover.

## Success Criteria
- Source tags accurately represent the `source_line_ids` field from the API.
- Tags display cleanly within the reading text.
- Hovering reveals the exact snippet text.
- Clicking transitions the UI to the `transcript` tab and seeks the audio/transcript.

## Tech Stack
- Next.js 14, React (Web), Tailwind CSS v4.

## Task Breakdown
| Task ID | Name | Agent | Skills | Priority | Dependencies | Status |
|---|---|---|---|---|---|---|
| T1 | **Tab Navigation Logic** | `frontend-specialist` | `react-best-practices` | P0 | None | TODO |
| | *Input:* Page component state.<br/>*Output:* Context or props to programmatically switch from "notes" tab to "transcript" tab and trigger `seekTo(time)`.<br/>*Verify:* Clicking a programmatic button successfully swaps tabs and scrolls. |
| T2 | **Source Tag Component** | `frontend-specialist` | `frontend-design`, `tailwind-patterns` | P0 | T1 | TODO |
| | *Input:* Tag ID and text.<br/>*Output:* A semantic inline generic component with hover states (Tooltip) and click handlers.<br/>*Verify:* Hovering expands/shows the tooltip without shifting the document layout. |
| T3 | **Documentation Content Parser** | `frontend-specialist` | `clean-code` | P1 | T2 | TODO |
| | *Input:* Raw `content_blocks` from the artifact.<br/>*Output:* Rendered React elements with inline `Source Tag` components replacing or appended to the text.<br/>*Verify:* Notes render correctly with inline tags based on the `source_line_ids` map. |
| T4 | **Transcript Timestamp Mapping** | `frontend-specialist` | `clean-code` | P1 | T3 | TODO |
| | *Input:* Transcript Segment IDs in `source_line_ids`.<br/>*Output:* Finding the exact `start_time` for the given segment ID in the `transcription.transcript` array to pass to the seek function.<br/>*Verify:* Clicking a tag correctly maps the string ID to the numeric `start_time`. |

## Phase X: Verification Checklist
- [ ] Run Lint / Type check (`npm run lint && npx tsc --noEmit`)
- [ ] Check UX & Touch Targets (No layout shifts on hover)
- [ ] Manual test: Hover over tags, verify tooltip content.
- [ ] Manual test: Click tag, verify tab switch.
- [ ] Manual test: Verify exact segment is highlighted in transcript view.
