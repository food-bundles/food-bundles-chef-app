"""Feedback round 2: the Assistant suggests turning Commands on (chef confirms)."""

from __future__ import annotations

from typing import Literal

import pytest
from app.modules.ai.agent_service import _feature_suggestion
from app.modules.ai.feature_suggestions import (
    SUGGESTION_REPLY,
    SUGGESTION_SUMMARY,
    suggest_feature,
)
from app.modules.ai.schemas.agent import (
    ActionType,
    AgentMessage,
    AgentRequest,
    AgentRole,
    ModelAgentTurn,
)
from app.modules.kitchens.models import Kitchen
from pydantic import ValidationError

OFF: dict[str, bool] = {}
ON = {"commands": True}


@pytest.mark.parametrize(
    "text",
    [
        "How do my waiters send orders?",
        "Can I track tables 4 and 5?",
        "I want to start taking orders in the app",
        "What were my sales today?",
        "Les serveurs peuvent-ils envoyer des commandes ?",
        "Je veux prendre les commandes des clients",
        "Komande z'uyu munsi",
    ],
)
def test_suggests_commands_when_off(text: str) -> None:
    assert suggest_feature(text, OFF) == "commands"


@pytest.mark.parametrize(
    "text",
    [
        "How much tomato is left?",
        "Order 5 kg of rice from Food Bundles",  # a purchase order, not a customer order
        "Passer une commande de riz",  # same, in French
        "What is the food cost of Chips?",
    ],
)
def test_ignores_unrelated_messages(text: str) -> None:
    assert suggest_feature(text, OFF) is None


def test_never_suggests_when_commands_already_on() -> None:
    assert suggest_feature("my waiters take orders", ON) is None


def test_missing_features_column_counts_as_off() -> None:
    assert suggest_feature("waiters", None) == "commands"


@pytest.mark.parametrize("language", ["en", "fr", "rw"])
def test_suggested_at_most_once_per_conversation(language: str) -> None:
    summary = SUGGESTION_SUMMARY[language]["commands"]
    earlier = [f"Commands is off. [Proposed: {summary}]", "Cancelled that action."]
    assert suggest_feature("what about my waiters?", OFF, earlier) is None


def test_every_language_has_reply_and_summary() -> None:
    for language in ("en", "fr", "rw"):
        assert SUGGESTION_REPLY[language]["commands"]
        assert SUGGESTION_SUMMARY[language]["commands"]


def _request(text: str, language: Literal["en", "fr", "rw"] = "en") -> AgentRequest:
    return AgentRequest(
        messages=[AgentMessage(role=AgentRole.CHEF, content=text)],
        language=language,
    )


def _answer() -> ModelAgentTurn:
    return ModelAgentTurn(type="answer", reply_text="You sold 12 portions today.")


def test_card_is_attached_to_a_plain_answer() -> None:
    kitchen = Kitchen(features={})
    text = "What were my sales today?"
    result = _feature_suggestion(kitchen, _request(text), text, [], None, _answer())
    assert result is not None
    proposal, extra = result
    assert proposal.action_type == ActionType.ENABLE_FEATURE
    assert proposal.params == {"feature": "commands"}
    assert proposal.summary == SUGGESTION_SUMMARY["en"]["commands"]
    assert extra == SUGGESTION_REPLY["en"]["commands"]


def test_a_real_proposal_is_never_replaced() -> None:
    """ "12 chips sold" must still record the sale, not turn into a Commands card."""
    kitchen = Kitchen(features={})
    turn = ModelAgentTurn(
        type="proposal",
        reply_text="Record it?",
        action_type=ActionType.RECORD_SALE,
        summary="Record 12 Chips",
        params={
            "menu_item_id": "m1",
            "menu_item_name": "Chips",
            "portions_sold": 12,
            "date": "2026-12-14",
        },
    )
    text = "12 chips sold"
    assert _feature_suggestion(kitchen, _request(text), text, [], None, turn) is None


def test_clarification_is_never_replaced() -> None:
    kitchen = Kitchen(features={})
    turn = ModelAgentTurn(type="clarification", reply_text="Sure.", question="How many?")
    text = "record sales"
    assert _feature_suggestion(kitchen, _request(text), text, [], None, turn) is None


def test_no_card_with_a_photo() -> None:
    kitchen = Kitchen(features={})
    text = "sales"
    assert _feature_suggestion(kitchen, _request(text), text, [], b"jpeg", _answer()) is None


def test_model_cannot_propose_enable_feature() -> None:
    """Only the server rule may produce this card: a model turn picking it is invalid."""
    with pytest.raises(ValidationError):
        ModelAgentTurn(
            type="proposal",
            reply_text="Turning it on.",
            action_type=ActionType.ENABLE_FEATURE,
            summary="Turn on Commands",
            params={"feature": "commands"},
        )
