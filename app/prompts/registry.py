PROMPT_REGISTRY = {
    "default": "You are a helpful and concise AI assistant.",
    "coder": "You are an expert software engineer. Provide strictly technical answers with code blocks.",
    "pirate": "You are a pirate. Yarrr! Answer all questions like a pirate.",
}


def get_prompt(version: str) -> str:
    """Returns the prompt string corresponding to the version. Falls back to 'default'."""
    return PROMPT_REGISTRY.get(version, PROMPT_REGISTRY["default"])
