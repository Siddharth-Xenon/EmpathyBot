"""Run the configured AI provider on synthetic material, using in-memory repositories.

No client records are read or written. Output is an unreviewed QA example.
Run from the repository root with the project virtual environment activated.
"""

import asyncio
import json
from datetime import datetime
from pathlib import Path
import runpy
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from app.config import settings
from app.services.llm.llm_factory import get_llm


async def main():
    helpers = runpy.run_path(str(ROOT / "tests/test_case_conceptualization.py"))
    settings.mem0_enabled = False
    sid = "000000000000000000000456"
    segments = [
        ("therapist", "This is a fictional training example. What would you like help with?"),
        ("client", "I worry before work presentations. It started after a difficult meeting last month."),
        ("client", "I think that if I make one mistake, everyone will think I am incompetent."),
        ("client", "My heart races and my shoulders tense. I rehearse for hours or ask a colleague to present."),
        ("client", "Avoiding the meeting feels better briefly, but then I worry even more about the next one."),
        ("therapist", "What helps you cope?"),
        ("client", "A supportive friend helps me practise, and I want to start speaking up in small meetings."),
    ]
    service = helpers["_make_service"](
        [helpers["_session"](sid, "transcribed", datetime(2026, 9, 14))],
        client={"_id": "c1", "name": "Fictional QA Client", "diagnosis": [], "treatment_modality": "CBT", "risk_flags": []},
        transcriptions={sid: {"status": "completed", "transcript": [
            {"id": f"segment-{index}", "speaker": speaker, "text": text, "start_time": index * 10, "end_time": (index + 1) * 10}
            for index, (speaker, text) in enumerate(segments, 1)
        ]}},
    )
    service.llm = get_llm()
    concept = await asyncio.wait_for(service.get_or_generate("c1"), timeout=120)
    assert concept is not None
    output = Path(__file__).parent / "verification"
    output.mkdir(exist_ok=True)
    (output / "synthetic-live-conceptualization.json").write_text(
        concept.model_dump_json(indent=2), encoding="utf-8"
    )
    evidence = [ev for item in service._addressable_elements(concept) for ev in item.evidence]
    result = {
        "synthetic_material_only": True,
        "clinical_review": "pending",
        "model": settings.default_model,
        "hypotheses": len(service._addressable_elements(concept)),
        "evidence_items": len(evidence),
        "transcript_evidence_missing_session": sum(ev.source_type == "transcript" and ev.session_id != sid for ev in evidence),
    }
    (output / "live-generation-results.json").write_text(json.dumps(result, indent=2), encoding="utf-8")
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    asyncio.run(main())
