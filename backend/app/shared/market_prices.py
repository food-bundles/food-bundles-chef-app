"""
Market price provider interface for Phase 4 price comparison.

Chefs can compare Food Bundles prices against local market prices to make
informed ordering decisions.
"""
from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from decimal import Decimal
from typing import Protocol


@dataclass
class MarketPrice:
    """Market price for an ingredient at a point in time."""
    
    ingredient_name: str
    price_per_unit: Decimal
    unit: str  # kg, L, piece, etc.
    currency: str  # ISO 4217
    source: str  # "local_market", "competitor", "manual_entry"
    location: str | None = None  # Optional market location


class MarketPriceProvider(ABC):
    """
    Abstract interface for market price providers.
    
    Implementations:
    - MockProvider: Returns None (no prices available)
    - ManualEntryProvider: Chef-entered prices stored per kitchen
    - Future: Integration with market data APIs
    """
    
    @abstractmethod
    async def get_price(
        self,
        ingredient_name: str,
        kitchen_id: str,
        country: str,
    ) -> MarketPrice | None:
        """
        Get current market price for an ingredient.
        
        Args:
            ingredient_name: Name of the ingredient
            kitchen_id: Kitchen UUID (for manual entries)
            country: ISO 3166-1 alpha-2 country code
            
        Returns:
            MarketPrice if available, None otherwise
        """
        ...


class MockMarketPriceProvider(MarketPriceProvider):
    """Mock provider that always returns None (Phase 4 initial implementation)."""
    
    async def get_price(
        self,
        ingredient_name: str,
        kitchen_id: str,
        country: str,
    ) -> MarketPrice | None:
        """Always returns None - no market data available yet."""
        return None


class FavorablePriceChecker:
    """
    Check if Food Bundles price is favorable compared to market price.
    
    Configuration:
    - PRICE_FAVORABLE_MARGIN_PCT: Percentage margin (default 0 = at or below market)
    """
    
    def __init__(self, margin_pct: float = 0.0):
        """
        Initialize price checker.
        
        Args:
            margin_pct: Allowed margin percentage (0 = FB ≤ market, 5 = FB ≤ market * 1.05)
        """
        self.margin_pct = margin_pct
    
    def is_favorable(
        self,
        fb_price: Decimal,
        market_price: Decimal | None,
    ) -> bool | None:
        """
        Check if Food Bundles price is favorable.
        
        Args:
            fb_price: Food Bundles price per unit
            market_price: Market price per unit (None if unavailable)
            
        Returns:
            True if FB price is favorable
            False if market price is better
            None if market price unavailable (can't compare)
        """
        if market_price is None:
            return None  # Can't determine without market price
        
        threshold = market_price * (Decimal('1.0') + Decimal(str(self.margin_pct)) / Decimal('100'))
        return fb_price <= threshold


# Global provider instance (can be swapped for testing or different implementations)
_market_price_provider: MarketPriceProvider = MockMarketPriceProvider()


def get_market_price_provider() -> MarketPriceProvider:
    """Get the current market price provider."""
    return _market_price_provider


def set_market_price_provider(provider: MarketPriceProvider) -> None:
    """Set a different market price provider (for testing or production)."""
    global _market_price_provider
    _market_price_provider = provider
