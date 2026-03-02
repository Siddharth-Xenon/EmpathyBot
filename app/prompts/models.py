from __future__ import annotations

from typing import Optional

from pydantic import BaseModel, Field


class PromptVersion(BaseModel):
    """A single version of a prompt with its content and LLM parameters."""

    version: str = Field(..., description="Version string, e.g. '1.0', '2.0'")
    content: str = Field(
        ..., description="The prompt text. May contain {variable} placeholders."
    )
    temperature: Optional[float] = Field(
        None, description="Suggested LLM temperature. None means use caller's default."
    )
    description: Optional[str] = Field(
        None, description="Human-readable description of this version."
    )
    is_latest: bool = Field(
        default=False, description="Whether this is the latest/default version."
    )


class PromptDefinition(BaseModel):
    """A named prompt with one or more versions. Loaded from a TOML file."""

    name: str = Field(..., description="Unique prompt identifier, e.g. 'risk_detection'")
    domain: str = Field(
        ..., description="Feature domain this prompt belongs to, e.g. 'documentation'"
    )
    description: Optional[str] = Field(
        None, description="What this prompt is used for."
    )
    versions: list[PromptVersion] = Field(
        ..., min_length=1, description="At least one version is required."
    )

    @property
    def latest(self) -> PromptVersion:
        """Return the version marked is_latest, or the last version in the list."""
        for v in self.versions:
            if v.is_latest:
                return v
        return self.versions[-1]

    def get_version(self, version: str) -> PromptVersion | None:
        """Return a specific version by its version string."""
        for v in self.versions:
            if v.version == version:
                return v
        return None


class RenderedPrompt(BaseModel):
    """Result of resolving a prompt: final text with variables substituted + metadata."""

    text: str
    temperature: Optional[float] = None
    prompt_name: str
    version: str
