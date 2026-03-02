# Project Plan: Client Profile Implementation

## Overview
This plan outlines the frontend implementation of the Client Profile system in the Empathy application. The backend capabilities are already complete (via `/clients` endpoints). The frontend dashboard will be completely updated to display patients (clients) rather than isolated sessions. Users can navigate, create, search, and manage clients from the dashboard, and access individual client session histories.

## Project Type
**WEB** (Next.js Application)

## Success Criteria
1. Users view a list of all active clients (patients) on the main dashboard (`app/page.tsx`).
2. Users can search for specific clients by name on the dashboard.
3. Users can create new clients or update existing client details.
4. Users can click on a client card to navigate to their detailed profile and view all tied sessions.
5. Users can soft-delete clients.
6. New sessions can be linked to an existing client via a dropdown or selector.

## Tech Stack
- **Framework:** Next.js (App Router)
- **Styling:** Tailwind CSS v4, Lucide React (for icons)
- **Forms:** React Hook Form / Native React state
- **Data Fetching:** Fetch API with native React (or SWR/React Query if already present)

## File Structure
Proposed additions/modifications to the `frontend_next` structure:
```text
frontend_next/
├── app/
│   ├── page.tsx                   # (MODIFIED) Main Dashboard now shows Client List & Search
│   ├── clients/
│   │   ├── [id]/
│   │   │   └── page.tsx           # Client Details & Sessions view
├── app/components/
│   ├── clients/
│   │   ├── ClientForm.tsx         # Reusable Create/Edit form
│   │   ├── ClientList.tsx         # Display grid/table (optional)
│   │   └── SessionList.tsx        # List of sessions for a client (optional)
├── lib/
│   ├── api/
│   │   └── clients.ts             # API fetching functions for `/clients`
```

## Task Breakdown

### Task 1: API Integration Layer
- **Agent:** `frontend-specialist`
- **Skill:** `api-patterns`
- **INPUT:** `API_DOCUMENTATION.md` specs for `/clients`
- **OUTPUT:** Implement `lib/api/clients.ts` exporting functions: `fetchClients`, `searchClients`, `fetchClientDetails`, `createClient`, `updateClient`, `deleteClient`, `fetchClientSessions`. Define TypeScript types for `Client`.
- **VERIFY:** Ensure types match backend `[{"id": "...", "name": "...", "status": "active"}]` structure.

### Task 2: Dashboard UI Refactor (Client List)
- **Agent:** `frontend-specialist`
- **Skill:** `frontend-design`
- **Priority:** High
- **Dependencies:** Task 1
- **INPUT:** `fetchClients` and `searchClients` from API layer, existing `app/page.tsx`
- **OUTPUT:** Refactor `app/page.tsx` to display patients instead of generic sessions. Include a search bar that calls the search API, and display clients as clickable cards that route to `/clients/[id]`.
- **VERIFY:** Loading the dashboard shows list of clients; search filters the list correctly.

### Task 3: Client Creation & Editing
- **Agent:** `frontend-specialist`
- **Skill:** `frontend-design`
- **Priority:** High
- **Dependencies:** Task 1, Task 2
- **INPUT:** `createClient` and `updateClient` API methods
- **OUTPUT:** Create `ClientForm.tsx` component. Use it in a modal or dedicated page to add new clients and edit existing ones from the dashboard.
- **VERIFY:** Submitting form sends correct POST/PUT, dashboard client list updates reflecting changes. Validation works (Name, Phone required).

### Task 4: Client Detail Page (Sessions View)
- **Agent:** `frontend-specialist`
- **Skill:** `frontend-design`
- **Priority:** High
- **Dependencies:** Task 1
- **INPUT:** `fetchClientDetails` and `fetchClientSessions`
- **OUTPUT:** Implement `app/clients/[id]/page.tsx` displaying the client's information and a list of all their historical sessions. (Can reuse styling from the old dashboard sessions list).
- **VERIFY:** Navigating to `/clients/[id]` shows client info and session list correctly matching database.

### Task 5: Session Creation Link
- **Agent:** `frontend-specialist`
- **Skill:** `frontend-design`
- **Priority:** Medium
- **Dependencies:** Task 1
- **INPUT:** Existing "Create Session" flow, `fetchClients`
- **OUTPUT:** Modify the session creation modal/page (likely in the client detail page or global) to include an optional dropdown/searchable select to tie the session to an existing `client_id`.
- **VERIFY:** Creating a session with a selected client saves the `client_id` properly via the `POST /sessions/` endpoint.

---

## ✅ PHASE X: Verification Checklist
Required checks when implementing this plan:
- [ ] **Lint & Type Check**: Run `npm run lint` and `npx tsc --noEmit` on `frontend_next` - Must pass.
- [ ] **Accessibility (UX Audit)**: Ensure forms have proper labels, error states are visible, and color contrast meets standards. Use `python .agent/skills/frontend-design/scripts/ux_audit.py .` if available.
- [ ] **Backend Integrity**: Verify no hard-deletes occur on clients from UI actions (backend handles soft deletes, but ensure UI handles the response properly).
- [ ] **Runtime Validation**: Start dev server, perform CRUD operations, and link a session manually in browser to verify e2e flow.
