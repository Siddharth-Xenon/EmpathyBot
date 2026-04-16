from typing import Any, Dict, List
from pydantic import BaseModel, Field

from app.services.ai_features.base import IAServiceFeature
from app.services.llm.llm_factory import get_llm
from app.prompts import prompt_manager
from app.config import settings


class RiskDetectionResult(BaseModel):
    """Structured result of the LLM risk detection pass over a transcript."""
    risk_detected: bool = Field(description="Whether risk was detected")
    risk_type: List[str] = Field(
        description="List of strings: 'SI', 'SH', 'Abuse', or empty list"
    )
    explanation: str = Field(
        description="Brief explanation of why risk was detected or 'none'"
    )
    flagged_line_ids: List[int] = Field(
        description="List of integer line IDs from the transcript that indicate the risk"
    )


class NoteContentBlock(BaseModel):
    """A single clinical sentence with references to the supporting transcript lines."""
    text: str = Field(description="The clinical sentence generated.")
    source_line_ids: List[int] = Field(
        description="List of transcript line IDs supporting this sentence."
    )
    has_unverified_claims: bool = Field(
        default=False,
        description="Indicates if the LLM hallucinated the source IDs or provided none"
    )


class NoteSection(BaseModel):
    """A named section of a clinical note containing one or more content blocks."""
    section_name: str = Field(description="Name of the section")
    content_blocks: List[NoteContentBlock] = Field(
        description="List of content blocks making up this section"
    )


class NoteGenerationResult(BaseModel):
    """Top-level container for all sections produced by the note generation LLM call."""
    note_sections: List[NoteSection] = Field(
        description="All sections of the generated note"
    )


class DocumentationFeature(IAServiceFeature):
    """
    Generates clinical documentation / session notes using Gemini based on a therapist template.
    It passes the transcript and template into an LLM and expects structured JSON output.
    """

    def __init__(self):
        self.llm = get_llm()

    def _format_transcript_for_prompt(self, transcript: List[Dict[str, Any]]) -> str:
        lines = []
        for index, item in enumerate(transcript):
            speaker = item.get("speaker", "UNKNOWN")
            text = item.get("text", "")
            lines.append(f'<t id="{index}" s="{speaker}">{text}</t>')
        return "\n".join(lines)

    async def _detect_risk(self, formatted_transcript: str) -> Dict[str, Any]:
        prompt = prompt_manager.get("risk_detection")

        try:
            result = await self.llm.generate_structured(
                prompt=formatted_transcript,
                schema=RiskDetectionResult,
                system_prompt=prompt.text,
                temperature=prompt.temperature or 0.1,
            )
            return result.model_dump()
        except Exception as e:
            return {
                "risk_detected": False,
                "risk_type": [],
                "explanation": f"Failed to parse LLM structured output for risk detection: {str(e)}",
                "flagged_line_ids": [],
            }

    def _verify_source_ids(
        self,
        note_sections: List[NoteSection],
        transcript_len: int
    ) -> List[NoteSection]:
        """
        Strip out any source_line_ids that don't correspond to a real
        transcript line. Catches hallucinated IDs before they reach the UI.
        """
        valid_ids = {i for i in range(transcript_len)}

        for section in note_sections:
            for block in section.content_blocks:
                original = block.source_line_ids
                block.source_line_ids = [i for i in original if i in valid_ids]
                block.has_unverified_claims = len(block.source_line_ids) == 0

        return note_sections

    async def _generate_note(
        self, formatted_transcript: str, template: Dict[str, Any], transcript_len: int,
        client_context: Dict[str, Any] | None = None,
    ) -> Dict[str, Any]:
        # Extract sections constraints to guide the LLM
        sections_info = ""
        template_sections = template.get("sections", [])
        if not template_sections:
            # Fallback to simple SOAP
            template_sections = [
                {"name": "Subjective", "description": "Client's reporting of symptoms"},
                {"name": "Objective", "description": "Therapist's observations"},
                {"name": "Assessment", "description": "Clinical assessment"},
                {"name": "Plan", "description": "Next steps"},
            ]

        for s in template_sections:
            sections_info += f"- **{s['name']}**: {s.get('description', 'No specific instructions')}\n"

        # Build client context string for the prompt
        context_parts = []
        ctx = client_context or {}
        if ctx.get("diagnosis"):
            context_parts.append(f"Diagnosis: {', '.join(ctx['diagnosis'])}")
        if ctx.get("treatment_modality"):
            context_parts.append(f"Treatment Modality: {ctx['treatment_modality']}")
        if ctx.get("pronouns"):
            context_parts.append(f"Pronouns: {ctx['pronouns']}")
        client_info = "\n".join(context_parts) if context_parts else "None provided."

        prompt = prompt_manager.get(
            "note_generation",
            sections_info=sections_info,
            client_context=client_info,
        )

        try:
            result = await self.llm.generate_structured(
                prompt=formatted_transcript,
                schema=NoteGenerationResult,
                system_prompt=prompt.text,
                temperature=prompt.temperature or 0.2,
            )
            result.note_sections = self._verify_source_ids(result.note_sections, transcript_len)
            return result.model_dump()
        except Exception as e:
            return {
                "note_sections": [
                    {
                        "section_name": "Error",
                        "content_blocks": [
                            {
                                "text": f"Failed to parse LLM structured output for note generation. {str(e)}",
                                "source_line_ids": [],
                            }
                        ],
                    }
                ]
            }

    async def execute(
        self, transcript: List[Dict[str, Any]], session_metadata: Dict[str, Any]
    ) -> Dict[str, Any]:
        """
        Executes the documentation generation pipeline:
        1. Format Transcript
        2. Detect Risk (SI/SH/Abuse)
        3. Generate Note based on template
        """

        # Format the transcript into string with <t id="X"> XML tags
        formatted_transcript = self._format_transcript_for_prompt(transcript)

        # 1. Run Risk Detection (Optional: Could be parallelized via asyncio.gather)
        risk_flags = await self._detect_risk(formatted_transcript)

        # 2. Extract template selection. If none provided, we pass an empty dict which falls back to SOAP.
        # Ensure session_metadata contains 'template' if specific is needed.
        template = session_metadata.get("template", {})

        # 3. Generate Note (with client clinical context if available)
        client_context = session_metadata.get("client_context")
        note_content = await self._generate_note(
            formatted_transcript, template, len(transcript),
            client_context=client_context,
        )

        # Rewrite source_line_ids from List[int] to Dict[str, str] mapping segment ID to text
        for section in note_content.get("note_sections", []):
            for block in section.get("content_blocks", []):
                original_ids = block.get("source_line_ids", [])
                mapped_sources = {}
                for i in original_ids:
                    if isinstance(i, int) and 0 <= i < len(transcript):
                        segment = transcript[i]
                        seg_id = str(segment.get("id", i))
                        mapped_sources[seg_id] = segment.get("text", "")
                block["source_line_ids"] = mapped_sources

        return {
            "type": "documentation",
            "session_id": session_metadata.get("session_id", ""),
            "risk_flags": risk_flags,
            "document_format": template.get("name", "SOAP"),
            "content": note_content.get("note_sections", []),
            "metadata": {
                "model_used": settings.default_model,
                "template_id": template.get("_id", None),
            },
        }
