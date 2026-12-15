"""Today's stock with the mockup numbers (spec screen 10)."""

from __future__ import annotations

from decimal import Decimal

from app.domain.stock_day import average_service_use, low_level, stock_day


def test_chicken_1_0_plus_5_0_minus_4_1_is_1_9() -> None:
    # Start 1.0; Receive +5.0 → 6.0; commands take 2.5, 1.2 and 0.4 → 1.9.
    sd = stock_day(
        Decimal("1.0"),
        [
            ("delivery", Decimal("6.0")),
            ("command_use", Decimal("3.5")),
            ("command_use", Decimal("2.3")),
            ("command_use", Decimal("1.9")),
        ],
    )
    assert (sd.start, sd.received, sd.used, sd.counted, sd.left) == (
        Decimal("1.0"),
        Decimal("5.0"),
        Decimal("4.1"),
        Decimal("0"),
        Decimal("1.9"),
    )


def test_cancel_puts_back_and_count_is_the_difference() -> None:
    sd = stock_day(
        Decimal("2.0"),
        [
            ("command_use", Decimal("1.4")),
            ("command_return", Decimal("1.7")),
            ("count", Decimal("1.5")),
        ],
    )
    assert sd.used == Decimal("0.3")
    assert sd.counted == Decimal("-0.2")
    assert sd.left == Decimal("1.5")
    assert sd.start + sd.received - sd.used + sd.counted == sd.left


def test_no_entries_today_left_is_start() -> None:
    sd = stock_day(Decimal("0.3"), [])
    assert sd.left == Decimal("0.3")


def test_low_and_very_low() -> None:
    # Amber below one service's use, red below half of it.
    assert low_level(Decimal("1.9"), Decimal("3.5"), Decimal("1"), Decimal("0.5")) == "low"
    assert low_level(Decimal("0.2"), Decimal("0.5"), Decimal("1"), Decimal("0.5")) == "very_low"
    assert low_level(Decimal("8.4"), Decimal("3.6"), Decimal("1"), Decimal("0.5")) == "ok"
    assert low_level(Decimal("0"), None, Decimal("1"), Decimal("0.5")) == "ok"


def test_a_level_set_by_the_chef_wins_over_usage_history() -> None:
    # Amber below the chef's level, red below half of it; no usage history needed.
    assert (
        low_level(Decimal("4"), None, Decimal("1"), Decimal("0.5"), manual_level=Decimal("5"))
        == "low"
    )
    assert (
        low_level(Decimal("2"), None, Decimal("1"), Decimal("0.5"), manual_level=Decimal("5"))
        == "very_low"
    )
    assert (
        low_level(Decimal("5"), None, Decimal("1"), Decimal("0.5"), manual_level=Decimal("5"))
        == "ok"
    )
    assert (
        low_level(
            Decimal("9"), Decimal("20"), Decimal("1"), Decimal("0.5"), manual_level=Decimal("5")
        )
        == "ok"
    )
    # Zero or no level: the usage rule applies as before.
    assert (
        low_level(
            Decimal("1.9"), Decimal("3.5"), Decimal("1"), Decimal("0.5"), manual_level=Decimal("0")
        )
        == "low"
    )
    assert low_level(Decimal("1"), None, Decimal("1"), Decimal("0.5"), manual_level=None) == "ok"


def test_average_service_use_ignores_days_without_use() -> None:
    assert average_service_use([Decimal("4"), Decimal("0"), Decimal("2")]) == Decimal("3")
    assert average_service_use([]) is None
