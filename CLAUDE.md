# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Product Context

AI assistant for **psychologists** running multiple therapy sessions per day. MVP scope — not a CRM.

- **"Session"** = therapy session, not a technical/API session.
- Client Session Management exists only to attach transcripts to a client/date. Keep it minimal.
- Transcription converts therapy audio recordings to diarized text (source of truth).
- First AI feature: **Documentation generation** auto-writes clinical notes from a transcript, saving 15–20 min per session.

## Dev Commands

```bash
# Backend (from repo root) — always activate venv first
source venv/Scripts/activate
uvicorn app.main:app --reload --port 8001

# Tests
pytest
pytest tests/test_chat.py::test_health_check

# Frontend
cd frontend_next && npm run dev   # port 3000
npm run build
npm run lint
```

## Required Environment Variables

Backend `.env` at repo root:
```
GEMINI_API_KEY=
SARVAM_API_KEY=
MONGO_DB_CONN_STR=
DEFAULT_MODEL=gemini-3-flash-preview
TRANSCRIPTION_PROVIDER=sarvam
JWT_SECRET=                       # REQUIRED in prod — signs auth tokens. If blank, an ephemeral per-process secret is used (dev only; tokens drop on restart).
CORS_ALLOW_ORIGINS=http://localhost:3000   # comma-separated allowlist of frontend origins. Never "*" (this app serves PHI).
REGISTRATION_ENABLED=true         # set false to disable public /auth/register after onboarding therapists.
```

Frontend `frontend_next/.env.local`:
```
NEXT_PUBLIC_API_URL=http://127.0.0.1:8001
```
Without this, Next.js proxies `/api/*` to `http://127.0.0.1:8001` (configured in `next.config.ts`).

## Architecture & Non-Obvious Decisions

- **Frontend never calls the backend directly** — all requests go to `/api/*`, which Next.js rewrites to the backend. The `fetchClient` in `lib/api/client.ts` uses this prefix.
- **Audio files go to GCS, not local disk** — `session_service.py` uploads to the `empathy-audio-uploads-*` bucket, then passes the `gs://` URI to the transcription provider. There is no local file storage in production.
- **AI features are registered in a dict** — `FEATURE_REGISTRY` in `app/services/session_service.py` maps feature name strings to `IAServiceFeature` instances. Adding a new feature requires registering it there and adding its type to `ArtifactType` in `app/models/artifacts.py`.
- **Backend port differs by environment** — dev runs on `8001`, Docker/Cloud Run uses `8080`.
- **Transcription is synchronous inside an async route** — `TranscriptionService.transcribe_file()` is a blocking call; wrapping it in `asyncio.to_thread` would be needed for concurrent requests.
- **Multi-tenant auth via `user_id`** — every data route requires a JWT (`get_current_user` in `app/api/dependencies.py`). Each record in `clients`/`sessions`/`transcriptions`/`artifacts`/`templates` carries a `user_id` (the owning therapist). Isolation is enforced at entry points: `ClientRepository`/`SessionRepository` scope every query by `user_id`, and child collections (transcripts, artifacts, mem0 memories keyed by the globally-unique `client_id`) are reached only after an owner-scoped parent lookup. Services are constructed with the `user_id` (e.g. `SessionService(db, user_id)`). Pre-existing records need `python -m app.scripts.backfill_user_id <email>` to gain an owner, or they become invisible.

## Agent & Skill System

This repo includes an "Antigravity Kit" framework in `.agent/`. Before doing domain-specific work, read:
- `.agent/rules/GEMINI.md` — global rules (always active)
- `.agent/ARCHITECTURE.md` — agent/skill index
- `.agent/agents/{relevant-agent}.md` — specialist persona + its `skills:` frontmatter
- `.agent/skills/{skill}/SKILL.md` — specific knowledge module

Rule priority: **GEMINI.md (P0) > Agent .md (P1) > SKILL.md (P2)**

Validation scripts live in `.agent/skills/*/scripts/` and `.agent/scripts/`. Run relevant scripts after changes; summarize output before auto-fixing.

## Agent skills

### Issue tracker

Issues and PRDs live as markdown files under `.scratch/<feature-slug>/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Five canonical triage roles (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`), recorded as a `Status:` line in each issue file. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context — one `CONTEXT.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.


# Development Guidelines

> **Philosophy**: Write code optimized for both human developers and AI collaboration. Reduce assumptions, minimize context requirements, and design for verification.

---

## 🎯 Core Principles

### 1. Reduce Assumptions

AI tools (and new developers) struggle when code requires implicit knowledge. Make everything explicit.

| ✅ Do | ❌ Don't |
|-------|----------|
| Use standard, well-known patterns | Invent custom abstractions unnecessarily |
| Prefer typed structures (Python type hints, TypeScript) | Use untyped dictionaries for complex data |
| Write verbose, self-documenting names | Use short cryptic abbreviations |
| Follow framework conventions (FastAPI, Pydantic) | Fight against framework patterns |

**Examples:**

```python
# ❌ Bad - requires assumptions
def process(f, opts=None):
    h = calc(f)
    return save(h, opts)

# ✅ Good - self-explanatory
def process_uploaded_file(
    file: UploadFile, 
    options: ProcessingOptions | None = None
) -> FileRecord:
    file_hash = calculate_content_hash(file)
    return save_file_record(file_hash, options)
```

---

### 2. Reduce Context Requirements

Each file/module should be understandable with minimal cross-referencing.

| Practice | Description |
|----------|-------------|
| **Keep files modular** | Each file should have a single, clear responsibility |
| **Co-locate documentation** | Put docstrings and comments where the code lives |
| **Clear boundaries** | Separate API routes, business logic, and data layers |
| **Self-contained tests** | Tests should explain expected behavior |
| **Avoid deep nesting** | Prefer flat module structures |

**File Organization:**

```
backend/
├── api/                    # FastAPI route handlers
│   ├── routes/
│   │   ├── auth.py        # Authentication endpoints
│   │   ├── emissions.py   # Carbon emission calculations
│   │   └── history.py     # Search history endpoints
│   └── dependencies.py    # Shared dependencies (auth, db)
├── services/              # Business logic
│   ├── carbon_calculator.py
│   ├── route_service.py   # Route computation logic
│   └── auth_service.py    # JWT/token handling
├── models/                # Pydantic models & MongoDB schemas
│   ├── schemas.py         # Request/Response schemas
│   └── database.py        # MongoDB document models
├── core/                  # Configuration & utilities
│   ├── config.py          # Environment settings
│   └── database.py        # MongoDB connection
└── tests/                 # Corresponding tests
```

---

### 3. Design for Verification

Build systems where failures are obvious and debugging is straightforward.

- **Every feature should be trivially testable**
- **Build dummy-proof interfaces** — if something breaks, it should be obvious *what* and *why*
- **Use assertions and validation** liberally in development
- **Return structured errors** with actionable messages

```python
# ✅ Good - clear error with context using FastAPI HTTPException
from fastapi import HTTPException, status

class EmissionCalculationError(Exception):
    def __init__(self, origin: str, destination: str, reason: str):
        self.origin = origin
        self.destination = destination
        self.reason = reason
        super().__init__(f"Emission calculation failed from '{origin}' to '{destination}': {reason}")

# Or use FastAPI's built-in exception handling
raise HTTPException(
    status_code=status.HTTP_400_BAD_REQUEST,
    detail={"error": "Invalid transport mode", "allowed": ["land", "sea", "air"]}
)
```

---

## 📋 Pre-Change Checklist

Before making any code change, verify:

- [ ] **Goal is clearly defined** — Can you describe the change in 2-3 sentences?
- [ ] **Dependencies are minimal** — Does this change require understanding unrelated files?
- [ ] **Names are self-explanatory** — Would a stranger understand variable/function names?
- [ ] **Verification exists** — Is there a test, type check, or validation?
- [ ] **Context is documented** — Are non-obvious decisions explained in comments?

---

## 🔄 AI-Augmented Workflow

Follow this workflow when using AI tools (Cursor, Claude, Copilot):

```
┌─────────────────────────────────────────────────────────────────┐
│  1. PLAN         Define the goal and scope clearly             │
│                  Break complex tasks into smaller pieces        │
├─────────────────────────────────────────────────────────────────┤
│  2. PROMPT       Provide context: relevant files, constraints   │
│                  Be specific about expected behavior            │
├─────────────────────────────────────────────────────────────────┤
│  3. GENERATE     Let AI write the initial implementation        │
├─────────────────────────────────────────────────────────────────┤
│  4. REVIEW       Check for correctness, security, style         │
│                  Verify assumptions match reality               │
├─────────────────────────────────────────────────────────────────┤
│  5. TEST         Run tests, verify behavior                     │
│                  Check edge cases                               │
├─────────────────────────────────────────────────────────────────┤
│  6. ITERATE      If issues found, refine prompt and repeat      │
└─────────────────────────────────────────────────────────────────┘
```

---

## 🔁 Incremental Development Workflow

Build features **incrementally** — complete each step, verify it works, then move to the next.

```
┌─────────────────────────────────────────────────────────────────┐
│                    BUILD → VERIFY → ITERATE                     │
├─────────────────────────────────────────────────────────────────┤
│  Step 1: Build ONE component/feature                            │
│          ↓                                                      │
│  Step 2: Verify it works (run server, test endpoint, check DB) │
│          ↓                                                      │
│  Step 3: Fix any issues before moving forward                   │
│          ↓                                                      │
│  Step 4: Move to next component (repeat)                        │
└─────────────────────────────────────────────────────────────────┘
```

### Why Incremental Development?

| Benefit | Explanation |
|---------|-------------|
| **Early bug detection** | Issues caught immediately, not buried in layers |
| **Easier debugging** | When something breaks, you know exactly what changed |
| **Clear progress** | Each verified step is a milestone |
| **AI-friendly** | Smaller context windows, focused changes |

### Verification at Each Step

| Component | Verification Method |
|-----------|---------------------|
| Project setup | `uvicorn app.main:app --reload` starts without errors |
| MongoDB connection | Health check endpoint returns DB status |
| Auth endpoints | Register user, login, get JWT, access protected route |
| Business services | Unit tests pass, manual API testing via Swagger |
| Integration | End-to-end flow works (register → login → use feature)

---

## 🏗️ Project-Specific Guidelines

### Backend (FastAPI + MongoDB)

| Area | Guideline |
|------|-----------|
| **Pydantic Models** | Use strict type hints, add `Field()` with descriptions, use validators |
| **Routes** | Use `APIRouter`, group by feature, document with docstrings |
| **Dependencies** | Use FastAPI's dependency injection for auth, DB sessions |
| **MongoDB** | Use Motor for async operations, define document schemas with Pydantic |
| **Authentication** | Implement JWT-based auth, use `OAuth2PasswordBearer` |
| **Tests** | Use pytest with `httpx.AsyncClient`, test both success and failure cases |

**Pydantic Example:**

```python
from pydantic import BaseModel, Field
from enum import Enum

class TransportMode(str, Enum):
    LAND = "land"
    SEA = "sea"
    AIR = "air"

class EmissionRequest(BaseModel):
    origin: str = Field(..., description="Origin location name or coordinates")
    destination: str = Field(..., description="Destination location name or coordinates")
    weight_kg: float = Field(..., gt=0, description="Cargo weight in kilograms")
    transport_mode: TransportMode = Field(..., description="Mode of transport")

    class Config:
        json_schema_extra = {
            "example": {
                "origin": "Mumbai, India",
                "destination": "Delhi, India",
                "weight_kg": 1000,
                "transport_mode": "land"
            }
        }
```

**MongoDB with Motor:**

```python
from motor.motor_asyncio import AsyncIOMotorClient
from typing import Optional
from datetime import datetime

async def save_search_history(
    db: AsyncIOMotorClient,
    user_id: str,
    search_data: dict
) -> str:
    document = {
        "user_id": user_id,
        "origin": search_data["origin"],
        "destination": search_data["destination"],
        "weight_kg": search_data["weight_kg"],
        "transport_mode": search_data["transport_mode"],
        "emissions_kg_co2": search_data["emissions"],
        "created_at": datetime.utcnow()
    }
    result = await db.search_history.insert_one(document)
    return str(result.inserted_id)
```

### Frontend (JavaScript/TypeScript + Mapbox)

| Area | Guideline |
|------|-----------|
| **Components** | One component per file, use TypeScript for props/state |
| **State** | Colocate state, lift only when necessary |
| **API Calls** | Centralize in hooks or services, handle loading/error states |
| **Map Integration** | Use Mapbox GL JS, separate map logic into dedicated hooks |
| **Styling** | Use consistent naming, prefer CSS modules or styled-components |

**Mapbox Integration Example:**

```javascript
// hooks/useMapRoutes.js
import { useEffect, useRef } from 'react';
import mapboxgl from 'mapbox-gl';

export function useMapRoutes(mapRef, routes) {
    useEffect(() => {
        if (!mapRef.current || !routes) return;

        const map = mapRef.current;
        
        // Clear existing route layers
        ['shortest-route', 'efficient-route'].forEach(id => {
            if (map.getLayer(id)) map.removeLayer(id);
            if (map.getSource(id)) map.removeSource(id);
        });

        // Add shortest route (blue)
        if (routes.shortest) {
            map.addSource('shortest-route', {
                type: 'geojson',
                data: routes.shortest.geojson
            });
            map.addLayer({
                id: 'shortest-route',
                type: 'line',
                source: 'shortest-route',
                paint: {
                    'line-color': '#3b82f6',
                    'line-width': 4
                }
            });
        }

        // Add most efficient route (green)
        if (routes.efficient) {
            map.addSource('efficient-route', {
                type: 'geojson',
                data: routes.efficient.geojson
            });
            map.addLayer({
                id: 'efficient-route',
                type: 'line',
                source: 'efficient-route',
                paint: {
                    'line-color': '#22c55e',
                    'line-width': 4,
                    'line-dasharray': [2, 2]
                }
            });
        }
    }, [mapRef, routes]);
}
```

### Carbon Emission Calculation

| Consideration | Implementation |
|---------------|----------------|
| **Emission Factors** | Document all constants with sources, store in config |
| **Transport Modes** | Use enum for type safety, validate against allowed modes |
| **Distance Calculation** | Use routing APIs (OSRM, OpenRouteService), fall back to haversine |
| **Result Storage** | Index by user_id and timestamp for efficient querying |

**Emission Constants Example:**

```python
# core/constants.py
# Emission factors in kg CO2 per tonne-kilometer
# Source: EPA Emission Factors Hub (2024)

EMISSION_FACTORS = {
    "land": 0.062,   # Road freight (average)
    "sea": 0.016,    # Container ship (average)
    "air": 0.602,    # Air cargo (average)
}

# Document your sources!
EMISSION_SOURCES = """
References:
- Land: EPA SmartWay Program, 2024
- Sea: IMO Fourth GHG Study, 2020
- Air: ICAO Carbon Emissions Calculator methodology
"""
```

---

## 🔒 Security Considerations

- **Never trust user input** — Validate locations, weights, and transport modes
- **Secure JWT handling** — Use strong secrets, set appropriate expiration
- **Rate limiting** — Protect routing API calls from abuse
- **Input sanitization** — Prevent injection in location queries
- **Audit trail** — Log user searches and access patterns
- **API key protection** — Never expose Mapbox/routing API keys to frontend

---

## 📝 Code Review Focus Areas

When reviewing code (human or AI-generated), check:

1. **Correctness** — Does it do what it claims?
2. **Security** — Any injection, exposure, or auth bypass risks?
3. **Performance** — Slow MongoDB queries? Missing indexes? Blocking async calls?
4. **Readability** — Can someone understand this in 5 minutes?
5. **Testability** — Is this code easy to test?
6. **Error Handling** — Are failures handled gracefully?

---

## 🚀 Quick Reference

### Naming Conventions

| Type | Convention | Example |
|------|------------|---------|
| Python functions | `snake_case` | `calculate_emissions()` |
| Python classes | `PascalCase` | `EmissionCalculator` |
| Python constants | `UPPER_SNAKE_CASE` | `MAX_CARGO_WEIGHT_KG` |
| Pydantic models | `PascalCase` | `EmissionRequest` |
| FastAPI routes | `snake_case` | `/api/v1/calculate_route` |
| JS/TS components | `PascalCase` | `RouteMap` |
| JS/TS hooks | `camelCase` with `use` prefix | `useMapRoutes()` |
| CSS classes | `kebab-case` | `.route-display-container` |

### Common Commands

```bash
# Backend (FastAPI)
uvicorn main:app --reload       # Start dev server
pytest                          # Run tests
pytest --cov=app               # Run tests with coverage

# Frontend
npm run dev                     # Start dev server
npm test                        # Run tests
npm run build                   # Production build

# MongoDB
mongosh                         # MongoDB shell
mongosh --eval "db.stats()"    # Quick DB stats

# Docker
docker-compose up               # Start all services
docker-compose down             # Stop all services
docker-compose logs -f          # View logs
```

### FastAPI Route Template

```python
from fastapi import APIRouter, Depends, HTTPException, status
from typing import List

router = APIRouter(prefix="/api/v1", tags=["emissions"])

@router.post("/calculate", response_model=EmissionResponse)
async def calculate_emissions(
    request: EmissionRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncIOMotorClient = Depends(get_database)
) -> EmissionResponse:
    """
    Calculate carbon emissions for cargo transport.
    
    - **origin**: Starting location
    - **destination**: End location  
    - **weight_kg**: Cargo weight in kilograms
    - **transport_mode**: land, sea, or air
    """
    try:
        result = await emission_service.calculate(
            origin=request.origin,
            destination=request.destination,
            weight_kg=request.weight_kg,
            mode=request.transport_mode
        )
        
        # Save to search history
        await save_search_history(db, current_user.id, result)
        
        return result
    except RouteNotFoundError as e:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(e)
        )
```

---

> **Remember**: The goal is to write code that's modular, testable, and self-documenting — optimized not just for humans but for AI collaboration. Follow FastAPI and Pydantic conventions for maximum clarity.
