from __future__ import annotations

import tomllib
from pathlib import Path
from typing import Optional

from app.prompts.models import PromptDefinition, RenderedPrompt

_DEFINITIONS_DIR = Path(__file__).parent / "definitions"


class PromptManager:
    """
    Central service for loading, resolving, and rendering prompts.

    Loads all .toml files from the definitions/ directory at init time.
    Prompts containing {variable} placeholders are substituted when
    **variables are passed to get(). Literal curly braces in prompt
    text must be escaped as {{ and }} if variables are used.

    Usage:
        prompt_manager.get("risk_detection")
        prompt_manager.get("note_generation", sections_info=info)
        prompt_manager.get("risk_detection", version="2.0")
        prompt_manager.get_text("default")  # backward compat
    """

    def __init__(self, definitions_dir: Path | None = None):
        self._definitions_dir = definitions_dir or _DEFINITIONS_DIR
        self._prompts: dict[str, PromptDefinition] = {}
        self._load_all()

    def _load_all(self) -> None:
        if not self._definitions_dir.exists():
            raise FileNotFoundError(
                f"Prompt definitions directory not found: {self._definitions_dir}"
            )
        for toml_path in sorted(self._definitions_dir.glob("*.toml")):
            self._load_file(toml_path)

    def _load_file(self, path: Path) -> None:
        domain = path.stem
        with open(path, "rb") as f:
            data = tomllib.load(f)

        for prompt_data in data.get("prompts", []):
            prompt_data["domain"] = domain
            definition = PromptDefinition(**prompt_data)

            if definition.name in self._prompts:
                raise ValueError(
                    f"Duplicate prompt name '{definition.name}' "
                    f"in {path.name} (already loaded from "
                    f"{self._prompts[definition.name].domain}.toml)"
                )
            self._prompts[definition.name] = definition

    def get(
        self,
        name: str,
        *,
        version: str | None = None,
        **variables: str,
    ) -> RenderedPrompt:
        """
        Resolve a prompt by name, optionally pinning a version and
        substituting {variable} placeholders.

        Returns a RenderedPrompt with the final text, temperature, and metadata.

        Raises:
            KeyError: If prompt name or requested version is not found.
        """
        if name not in self._prompts:
            raise KeyError(
                f"Unknown prompt '{name}'. "
                f"Available: {sorted(self._prompts.keys())}"
            )

        definition = self._prompts[name]

        if version:
            prompt_version = definition.get_version(version)
            if prompt_version is None:
                available = [v.version for v in definition.versions]
                raise KeyError(
                    f"Version '{version}' not found for prompt '{name}'. "
                    f"Available: {available}"
                )
        else:
            prompt_version = definition.latest

        text = prompt_version.content.strip()
        if variables:
            text = text.format_map(variables)

        return RenderedPrompt(
            text=text,
            temperature=prompt_version.temperature,
            prompt_name=name,
            version=prompt_version.version,
        )

    def get_text(
        self, name: str, *, version: str | None = None, **variables: str
    ) -> str:
        """Convenience method returning just the rendered text string."""
        return self.get(name, version=version, **variables).text

    def list_prompts(self) -> list[str]:
        """Return all registered prompt names."""
        return sorted(self._prompts.keys())

    def list_versions(self, name: str) -> list[str]:
        """Return all version strings for a given prompt."""
        if name not in self._prompts:
            raise KeyError(f"Unknown prompt '{name}'")
        return [v.version for v in self._prompts[name].versions]

    def get_definition(self, name: str) -> PromptDefinition:
        """Return the full PromptDefinition for introspection."""
        if name not in self._prompts:
            raise KeyError(f"Unknown prompt '{name}'")
        return self._prompts[name]


prompt_manager = PromptManager()
