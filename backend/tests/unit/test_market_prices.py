"""
Unit tests for market price provider and comparison (Phase 4).
"""
from decimal import Decimal

import pytest

from app.shared.market_prices import (
    FavorablePriceChecker,
    MarketPrice,
    MockMarketPriceProvider,
)


class TestMarketPrice:
    """Test MarketPrice dataclass."""
    
    def test_create_market_price(self):
        """Create market price with all fields."""
        price = MarketPrice(
            ingredient_name="Tomatoes",
            price_per_unit=Decimal("500"),
            unit="kg",
            currency="RWF",
            source="local_market",
            location="Kimironko Market",
        )
        assert price.ingredient_name == "Tomatoes"
        assert price.price_per_unit == Decimal("500")
        assert price.unit == "kg"
        assert price.currency == "RWF"
        assert price.source == "local_market"
        assert price.location == "Kimironko Market"
    
    def test_create_market_price_no_location(self):
        """Create market price without location."""
        price = MarketPrice(
            ingredient_name="Onions",
            price_per_unit=Decimal("300"),
            unit="kg",
            currency="RWF",
            source="manual_entry",
        )
        assert price.location is None


class TestMockMarketPriceProvider:
    """Test mock provider implementation."""
    
    @pytest.mark.asyncio
    async def test_always_returns_none(self):
        """Mock provider always returns None."""
        provider = MockMarketPriceProvider()
        
        price = await provider.get_price(
            ingredient_name="Tomatoes",
            kitchen_id="test-kitchen-id",
            country="RW",
        )
        assert price is None
    
    @pytest.mark.asyncio
    async def test_different_ingredients(self):
        """Mock provider returns None for any ingredient."""
        provider = MockMarketPriceProvider()
        
        for ingredient in ["Tomatoes", "Onions", "Rice", "Oil"]:
            price = await provider.get_price(
                ingredient_name=ingredient,
                kitchen_id="test-kitchen-id",
                country="RW",
            )
            assert price is None


class TestFavorablePriceChecker:
    """Test favorable price comparison logic."""
    
    def test_zero_margin_fb_cheaper(self):
        """FB cheaper than market with 0% margin."""
        checker = FavorablePriceChecker(margin_pct=0)
        
        result = checker.is_favorable(
            fb_price=Decimal("450"),
            market_price=Decimal("500"),
        )
        assert result is True
    
    def test_zero_margin_fb_equal(self):
        """FB equal to market with 0% margin."""
        checker = FavorablePriceChecker(margin_pct=0)
        
        result = checker.is_favorable(
            fb_price=Decimal("500"),
            market_price=Decimal("500"),
        )
        assert result is True
    
    def test_zero_margin_fb_more_expensive(self):
        """FB more expensive than market with 0% margin."""
        checker = FavorablePriceChecker(margin_pct=0)
        
        result = checker.is_favorable(
            fb_price=Decimal("550"),
            market_price=Decimal("500"),
        )
        assert result is False
    
    def test_five_percent_margin_within_range(self):
        """FB within 5% margin of market price."""
        checker = FavorablePriceChecker(margin_pct=5)
        
        # Market: 500, Threshold: 525 (500 * 1.05)
        # FB: 520 is within threshold
        result = checker.is_favorable(
            fb_price=Decimal("520"),
            market_price=Decimal("500"),
        )
        assert result is True
    
    def test_five_percent_margin_at_threshold(self):
        """FB exactly at 5% margin threshold."""
        checker = FavorablePriceChecker(margin_pct=5)
        
        # Market: 500, Threshold: 525 (500 * 1.05)
        result = checker.is_favorable(
            fb_price=Decimal("525"),
            market_price=Decimal("500"),
        )
        assert result is True
    
    def test_five_percent_margin_above_threshold(self):
        """FB above 5% margin threshold."""
        checker = FavorablePriceChecker(margin_pct=5)
        
        # Market: 500, Threshold: 525 (500 * 1.05)
        # FB: 530 is above threshold
        result = checker.is_favorable(
            fb_price=Decimal("530"),
            market_price=Decimal("500"),
        )
        assert result is False
    
    def test_market_price_none(self):
        """Cannot compare when market price is None."""
        checker = FavorablePriceChecker(margin_pct=0)
        
        result = checker.is_favorable(
            fb_price=Decimal("500"),
            market_price=None,
        )
        assert result is None
    
    def test_zero_market_price(self):
        """Handle zero market price."""
        checker = FavorablePriceChecker(margin_pct=0)
        
        # Any FB price is not favorable if market is free
        result = checker.is_favorable(
            fb_price=Decimal("100"),
            market_price=Decimal("0"),
        )
        assert result is False
    
    def test_very_small_prices(self):
        """Handle very small prices (cents)."""
        checker = FavorablePriceChecker(margin_pct=0)
        
        result = checker.is_favorable(
            fb_price=Decimal("0.50"),
            market_price=Decimal("0.60"),
        )
        assert result is True
    
    def test_large_prices(self):
        """Handle large prices."""
        checker = FavorablePriceChecker(margin_pct=10)
        
        # Market: 100,000, Threshold: 110,000
        result = checker.is_favorable(
            fb_price=Decimal("105000"),
            market_price=Decimal("100000"),
        )
        assert result is True


class TestRealisticScenarios:
    """Test realistic market price comparison scenarios."""
    
    def test_typical_vegetable_prices(self):
        """Typical vegetable price comparison."""
        checker = FavorablePriceChecker(margin_pct=0)
        
        # Tomatoes: FB 450 RWF/kg, Market 500 RWF/kg
        assert checker.is_favorable(Decimal("450"), Decimal("500")) is True
        
        # Onions: FB 350 RWF/kg, Market 300 RWF/kg
        assert checker.is_favorable(Decimal("350"), Decimal("300")) is False
        
        # Cabbage: FB 400 RWF/kg, Market 400 RWF/kg
        assert checker.is_favorable(Decimal("400"), Decimal("400")) is True
    
    def test_seasonal_variation(self):
        """Prices vary by season."""
        checker = FavorablePriceChecker(margin_pct=5)
        
        # During harvest: Market cheap, FB standard
        # Market: 200, FB: 250 (25% above) - not favorable
        assert checker.is_favorable(Decimal("250"), Decimal("200")) is False
        
        # Off-season: Market expensive, FB standard  
        # Market: 600, FB: 250 - favorable
        assert checker.is_favorable(Decimal("250"), Decimal("600")) is True
    
    def test_bulk_pricing(self):
        """Bulk orders with different unit prices."""
        checker = FavorablePriceChecker(margin_pct=0)
        
        # Rice 25kg bag: FB 15,000, Market 16,000
        # Per kg: FB 600, Market 640 - favorable
        assert checker.is_favorable(Decimal("15000"), Decimal("16000")) is True
    
    def test_imported_vs_local(self):
        """Compare imported (FB) vs local market prices."""
        checker = FavorablePriceChecker(margin_pct=10)
        
        # Imported rice: FB slightly more expensive but within 10% margin
        # Market: 1200, FB: 1300 (8.3% premium) - acceptable
        assert checker.is_favorable(Decimal("1300"), Decimal("1200")) is True
        
        # Local vegetables: FB should be competitive
        # Market: 300, FB: 350 (16.7% premium) - too expensive
        assert checker.is_favorable(Decimal("350"), Decimal("300")) is False
    
    def test_no_market_data_fallback(self):
        """When market data unavailable, cannot determine."""
        checker = FavorablePriceChecker(margin_pct=0)
        
        # Chef should still be able to order, just no comparison
        assert checker.is_favorable(Decimal("500"), None) is None


class TestEdgeCases:
    """Test edge cases and boundary conditions."""
    
    def test_negative_margin_strict(self):
        """Negative margin (FB must be cheaper than market)."""
        checker = FavorablePriceChecker(margin_pct=-5)
        
        # Market: 100, Threshold: 95 (100 * 0.95)
        # FB: 94 is favorable (cheaper than 95)
        assert checker.is_favorable(Decimal("94"), Decimal("100")) is True
        
        # FB: 96 is not favorable (more than 95)
        assert checker.is_favorable(Decimal("96"), Decimal("100")) is False
    
    def test_very_large_margin(self):
        """Very large allowed margin (100% = double price OK)."""
        checker = FavorablePriceChecker(margin_pct=100)
        
        # Market: 500, Threshold: 1000 (500 * 2)
        assert checker.is_favorable(Decimal("999"), Decimal("500")) is True
        assert checker.is_favorable(Decimal("1001"), Decimal("500")) is False
    
    def test_decimal_precision(self):
        """Maintain decimal precision in calculations."""
        checker = FavorablePriceChecker(margin_pct=2.5)
        
        # Market: 100, Threshold: 102.5 (100 * 1.025)
        # FB: 102.49 is favorable
        assert checker.is_favorable(Decimal("102.49"), Decimal("100")) is True
        
        # FB: 102.51 is not favorable
        assert checker.is_favorable(Decimal("102.51"), Decimal("100")) is False
    
    def test_fractional_prices(self):
        """Handle fractional currency units."""
        checker = FavorablePriceChecker(margin_pct=0)
        
        # USD cents: $4.99 vs $5.00
        assert checker.is_favorable(Decimal("4.99"), Decimal("5.00")) is True
        assert checker.is_favorable(Decimal("5.01"), Decimal("5.00")) is False
