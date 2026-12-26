"""App version numbers sent by the chef app (security hardening S2).

Pure helpers, no settings: the config validator and the version middleware both use them.
A version is 1 to 4 groups of digits separated by dots ("1.0.1"); anything else is refused.
"""

from __future__ import annotations

import re

_VERSION = re.compile(r"\d{1,6}(?:\.\d{1,6}){0,3}")


def parse_app_version(value: str | None) -> tuple[int, ...] | None:
    """`"1.0.1"` -> `(1, 0, 1)`. None when empty or not a plain version number."""
    if value is None:
        return None
    text = value.strip()
    if not _VERSION.fullmatch(text):
        return None
    return tuple(int(part) for part in text.split("."))


def version_below(version: tuple[int, ...], minimum: tuple[int, ...]) -> bool:
    """Whether `version` is older than `minimum`. Missing groups count as 0 (1.0 == 1.0.0)."""
    width = max(len(version), len(minimum))
    padded_version = version + (0,) * (width - len(version))
    padded_minimum = minimum + (0,) * (width - len(minimum))
    return padded_version < padded_minimum
