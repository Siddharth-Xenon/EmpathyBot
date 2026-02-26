from typing import Any, Dict, List
from app.services.ai_features.base import IAServiceFeature


class DocumentationFeature(IAServiceFeature):
    """
    Placeholder: Generates clinical documentation / session notes.
    Future implementation will use an LLM to produce structured notes
    (SOAP, DAP, or custom formats).
    """

    async def execute(
        self, transcript: List[Dict[str, Any]], session_metadata: Dict[str, Any]
    ) -> Dict[str, Any]:
        return {
            "type": "documentation",
            "placeholder": True,
            "message": "Documentation feature not yet implemented.",
            "document_format": "SOAP",
            "content_sections": {},
            "session_id": session_metadata.get("session_id", ""),
        }
