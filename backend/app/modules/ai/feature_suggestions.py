"""Server-side "turn this feature on?" suggestions for the Assistant.

Feedback round 2: Commands is hidden by default (Settings > Features). When the chef talks
about taking orders from waiters or tables, or about sales, while Commands is off, the
Assistant adds an `enable_feature` action card to its plain answer (never in place of a
real proposal or a clarifying question; see agent_service._feature_suggestion).

The rule is deterministic (keyword match), so it behaves the same on every provider and the
model cannot be talked into flipping a flag: the card is only a proposal, the chef confirms
it, and the app then calls `PUT /kitchens/{id}/features` itself.
"""

from __future__ import annotations

import re
from typing import Any, Literal

SuggestableFeature = Literal["commands"]

# Phrases that mean "orders from customers", per reply language. Bare "order"/"commande"
# is left out on purpose: in this app it also means a Food Bundles purchase order.
_COMMANDS_PATTERNS: tuple[re.Pattern[str], ...] = tuple(
    re.compile(p, re.IGNORECASE)
    for p in (
        # English
        r"\bwaiters?\b",
        r"\bwaitress(es)?\b",
        r"\bcommands?\b",
        r"\btables?\b",
        r"\btak(e|es|ing) (the |customer )?orders\b",
        r"\bcustomer orders?\b",
        r"\bsales?\b",
        r"\bsold\b",
        # French
        r"\bserveu(r|rs|se|ses)\b",
        r"\bcommandes? (des |de |du )?clients?\b",
        r"\bprendre (les |des )?commandes\b",
        r"\bventes?\b",
        r"\bvendu(e|s|es)?\b",
        # Kinyarwanda (draft, pending native-speaker review)
        r"\bkomande\b",
        r"\b(umu|aba)?seriveri\b",
        r"\bibyagurishijwe\b",
    )
)


def _enabled(features: dict[str, Any] | None, feature: str) -> bool:
    """Same default as GET /kitchens/{id}/features: a missing key means off."""
    return bool((features or {}).get(feature, False))


def _already_offered(feature: SuggestableFeature, earlier: list[str]) -> bool:
    """True when an earlier turn already carried this card (the app sends each proposal back
    as "... [Proposed: <summary>]", and summarised history keeps the summary too)."""
    summaries = [by_feature[feature] for by_feature in SUGGESTION_SUMMARY.values()]
    return any(summary in text for text in earlier for summary in summaries)


def suggest_feature(
    text: str, features: dict[str, Any] | None, earlier: list[str] | None = None
) -> SuggestableFeature | None:
    """The feature to propose turning on for this chef message, or None.

    Only proposes a feature that is currently off for the kitchen, and at most once per
    conversation: after the chef has seen (or cancelled) the card, the Assistant answers
    normally so questions about sales still get a real answer.
    """
    if _enabled(features, "commands"):
        return None
    if _already_offered("commands", earlier or []):
        return None
    if any(p.search(text) for p in _COMMANDS_PATTERNS):
        return "commands"
    return None


SUGGESTION_REPLY: dict[str, dict[SuggestableFeature, str]] = {
    "en": {
        "commands": (
            "Commands is turned off for this kitchen. Turn it on to record orders "
            "from waiters and tables?"
        ),
    },
    "fr": {
        "commands": (
            "Les commandes sont désactivées pour cette cuisine. Les activer pour "
            "enregistrer les commandes des serveurs et des tables ?"
        ),
    },
    # Draft — pending native-speaker review.
    "rw": {
        "commands": (
            "Komande zirahagaritswe muri iki gikoni. Uzifungure kugira ngo wandike "
            "komande z'abaseriveri n'ameza?"
        ),
    },
}

SUGGESTION_SUMMARY: dict[str, dict[SuggestableFeature, str]] = {
    "en": {"commands": "Turn on Commands"},
    "fr": {"commands": "Activer les commandes"},
    "rw": {"commands": "Fungura Komande"},  # Draft — pending native-speaker review.
}
