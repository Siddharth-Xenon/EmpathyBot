import tempfile
from pathlib import Path

import pytest

from app.prompts.manager import PromptManager
from app.prompts.models import RenderedPrompt


@pytest.fixture
def toml_dir(tmp_path: Path) -> Path:
    """Create a temp directory with test TOML files."""
    # chat.toml — two prompts, one with two versions
    (tmp_path / "chat.toml").write_text(
        """
[[prompts]]
name = "greeting"
description = "Test greeting prompt"

[[prompts.versions]]
version = "1.0"
is_latest = false
content = "Hello v1"

[[prompts.versions]]
version = "2.0"
is_latest = true
temperature = 0.5
content = "Hello v2"


[[prompts]]
name = "farewell"
description = "Test farewell prompt"

[[prompts.versions]]
version = "1.0"
is_latest = true
content = "Goodbye"
""",
        encoding="utf-8",
    )

    # feature.toml — prompt with a variable placeholder
    (tmp_path / "feature.toml").write_text(
        """
[[prompts]]
name = "templated"
description = "Prompt with variable"

[[prompts.versions]]
version = "1.0"
is_latest = true
temperature = 0.3
content = "Generate a report for {client_name} on {date}."
""",
        encoding="utf-8",
    )

    return tmp_path


@pytest.fixture
def manager(toml_dir: Path) -> PromptManager:
    return PromptManager(definitions_dir=toml_dir)


def test_list_prompts(manager: PromptManager):
    names = manager.list_prompts()
    assert names == ["farewell", "greeting", "templated"]


def test_get_latest_version(manager: PromptManager):
    result = manager.get("greeting")
    assert isinstance(result, RenderedPrompt)
    assert result.text == "Hello v2"
    assert result.version == "2.0"
    assert result.temperature == 0.5
    assert result.prompt_name == "greeting"


def test_get_pinned_version(manager: PromptManager):
    result = manager.get("greeting", version="1.0")
    assert result.text == "Hello v1"
    assert result.version == "1.0"
    assert result.temperature is None


def test_get_text_convenience(manager: PromptManager):
    text = manager.get_text("farewell")
    assert text == "Goodbye"


def test_variable_substitution(manager: PromptManager):
    result = manager.get("templated", client_name="Alice", date="2026-03-02")
    assert result.text == "Generate a report for Alice on 2026-03-02."
    assert result.temperature == 0.3


def test_missing_variable_raises(manager: PromptManager):
    with pytest.raises(KeyError):
        manager.get("templated", client_name="Alice")  # missing 'date'


def test_no_variables_leaves_placeholders(manager: PromptManager):
    """When no variables are passed, placeholders are left as-is."""
    result = manager.get("templated")
    assert "{client_name}" in result.text


def test_unknown_prompt_raises(manager: PromptManager):
    with pytest.raises(KeyError, match="Unknown prompt 'nonexistent'"):
        manager.get("nonexistent")


def test_unknown_version_raises(manager: PromptManager):
    with pytest.raises(KeyError, match="Version '9.9' not found"):
        manager.get("greeting", version="9.9")


def test_list_versions(manager: PromptManager):
    versions = manager.list_versions("greeting")
    assert versions == ["1.0", "2.0"]


def test_get_definition(manager: PromptManager):
    defn = manager.get_definition("greeting")
    assert defn.name == "greeting"
    assert defn.domain == "chat"
    assert len(defn.versions) == 2


def test_duplicate_name_raises(tmp_path: Path):
    """Two TOML files defining the same prompt name should fail."""
    (tmp_path / "a.toml").write_text(
        """
[[prompts]]
name = "dupe"
[[prompts.versions]]
version = "1.0"
is_latest = true
content = "first"
""",
        encoding="utf-8",
    )
    (tmp_path / "b.toml").write_text(
        """
[[prompts]]
name = "dupe"
[[prompts.versions]]
version = "1.0"
is_latest = true
content = "second"
""",
        encoding="utf-8",
    )
    with pytest.raises(ValueError, match="Duplicate prompt name 'dupe'"):
        PromptManager(definitions_dir=tmp_path)


def test_missing_dir_raises():
    with pytest.raises(FileNotFoundError):
        PromptManager(definitions_dir=Path("/nonexistent/path"))


def test_production_prompts_load():
    """Verify the real definitions/ TOML files load without errors."""
    manager = PromptManager()
    names = manager.list_prompts()
    assert "default" in names
    assert "risk_detection" in names
    assert "note_generation" in names
    assert len(names) >= 5


def test_backward_compat_get_prompt():
    """The old get_prompt() API still works."""
    from app.prompts.registry import get_prompt

    text = get_prompt("default")
    assert "helpful" in text.lower()

    # Unknown name falls back to default
    fallback = get_prompt("nonexistent_prompt_xyz")
    assert fallback == text
