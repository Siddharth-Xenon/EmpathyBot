"""Backward-compatible wrapper over PromptManager.

Existing code can continue calling:
    from app.prompts.registry import get_prompt
"""

from app.prompts.manager import prompt_manager


def get_prompt(version: str) -> str:
    """Returns the prompt string corresponding to the version. Falls back to 'default'."""
    try:
        return prompt_manager.get_text(version)
    except KeyError:
        return prompt_manager.get_text("default")
