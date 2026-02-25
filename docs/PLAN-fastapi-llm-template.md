# PLAN-fastapi-llm-template.md

## Goal
Build a flexible, extensible FastAPI backend template for an LLM chat service. It will support routing to Gemini (via `google-genai` SDK) for now, managing prompts via a simple in-memory Python dictionary for easy version control of <10 prompts, and provide a clean `async`-first architecture. It will be designed to easily add other providers using their native SDKs later if needed.

## Tech Stack
- **Framework**: `FastAPI` (High performance, async-first, automatic OpenAPI docs)
- **LLM SDK**: `google-genai` (Official Google GenAI SDK for Gemini access)
- **Validation/Settings**: `pydantic` v2
- **Server**: `uvicorn`

## File Structure
```text
.
├── app/
│   ├── main.py                  # FastAPI application instance & routing
│   ├── config.py                # Pydantic BaseSettings for env vars (API keys)
│   ├── api/
│   │   ├── dependencies.py      # Common DI (e.g., getting current LLM client)
│   │   └── routes/
│   │       └── chat.py          # Primary /chat endpoint
│   ├── services/
│   │   ├── base_llm.py          # Abstract base interface for LLM providers
│   │   └── gemini_service.py    # Core logic: calling google-genai SDK, handling streams
│   ├── schemas/
│   │   └── chat.py              # Pydantic request/response models
│   └── prompts/                 # Prompt Management
│       └── registry.py          # In-memory dictionary linking prompt versions
├── tests/                       # Pytest suite
├── requirements.txt
└── .env.example
```

## Tasks
- [ ] Task 1: Initialize project structure and `requirements.txt` → Verify: Folder tree exists, packages installable
- [ ] Task 2: Implement configuration (`config.py`) to handle API keys → Verify: Loads `.env.example` keys safely
- [ ] Task 3: Build Prompt Registry (`app/prompts/registry.py`) → Verify: Dictionary mapping works and returns formatted strings
- [ ] Task 4: Define Pydantic Schemas (`app/schemas/chat.py`) → Verify: Validates incoming chat history and model selection
- [ ] Task 5: Implement Generative AI Service (`app/services/gemini_service.py`) using `google-genai` → Verify: Can construct valid payload for Gemini
- [ ] Task 6: Create Chat Route and FastAPI App (`app/main.py`, `app/api/routes/chat.py`) → Verify: API boots up successfully
- [ ] Task 7: Implement Error Handling & Logging Middleware → Verify: Invalid API keys or down providers return clean 500/400 JSON errors.

## Done When
- [ ] `uvicorn app.main:app` starts without errors.
- [ ] `POST /chat` returns a valid LLM response.
- [ ] Swapping prompt versions via the registry doesn't break the system.

## Notes
- **Prompt Management:** Using `PROMPT_REGISTRY` in `app/prompts/registry.py`. Simple dict mapping (Option D from brainstorming).
- **Extensibility:** The `gemini_service.py` implements a common interface (`base_llm.py`) so we can easily add native SDK support for other providers later.
