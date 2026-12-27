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


_PLATFORMS = frozenset({"android", "ios", "web"})


def client_version_label(value: str | None) -> str:
    """The app version for logs: the version itself, "none" without the header (app 1.0.0
    and other clients send none) or "invalid" (never the raw text: no log injection)."""
    if value is None or not value.strip():
        return "none"
    parsed = parse_app_version(value)
    return ".".join(str(part) for part in parsed) if parsed else "invalid"


def client_platform_label(value: str | None) -> str:
    """The app platform for logs: android, ios, web, "none" without the header, else "other"."""
    if value is None or not value.strip():
        return "none"
    text = value.strip().lower()
    return text if text in _PLATFORMS else "other"


def upgrade_required(header_version: str | None, min_hard: str, *, block_unversioned: bool) -> bool:
    """Whether the server refuses this request with 426 Upgrade Required.

    Only when a hard minimum is set: a readable version below it is refused; a request with no
    (or an unreadable) version header is refused only when `block_unversioned` is on.
    """
    minimum = parse_app_version(min_hard)
    if minimum is None:
        return False
    version = parse_app_version(header_version)
    if version is None:
        return block_unversioned
    return version_below(version, minimum)
