from abc import ABC, abstractmethod
from typing import Any, Dict, List


class IAServiceFeature(ABC):
    """
    Abstract interface for AI-powered session analysis features.
    All concrete features (analysis, summary, documentation) must implement `execute`.
    """

    @abstractmethod
    async def execute(
        self, transcript: List[Dict[str, Any]], session_metadata: Dict[str, Any]
    ) -> Dict[str, Any]:
        """
        Process a session transcript and return the generated artifact content.

        Args:
            transcript: The diarized transcript list from the transcription provider.
            session_metadata: Session context (client_name, session_date, etc.).

        Returns:
            A dictionary containing the generated artifact content.
        """
        ...
