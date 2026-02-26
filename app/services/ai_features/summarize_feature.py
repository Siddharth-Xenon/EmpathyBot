from typing import Any, Dict, List
from app.services.ai_features.base import IAServiceFeature


class SummarizeFeature(IAServiceFeature):
    """
    Placeholder: Generates a concise summary of the therapy session.
    Future implementation will use an LLM to produce structured session summaries.
    """

    async def execute(
        self, transcript: List[Dict[str, Any]], session_metadata: Dict[str, Any]
    ) -> Dict[str, Any]:
        return {
            "type": "summary",
            "placeholder": True,
            "message": "Summarize feature not yet implemented.",
            "summary_text": "",
            "key_points": [],
            "session_id": session_metadata.get("session_id", ""),
        }
