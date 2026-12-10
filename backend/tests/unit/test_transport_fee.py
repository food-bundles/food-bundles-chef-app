"""
Unit tests for transport fee calculation (Phase 6).
"""
from decimal import Decimal

import pytest

from app.shared.transport_fee import (
    Coordinates,
    TransportFeeConfig,
    calculate_transport_fee,
    estimate_order_weight,
    haversine_distance,
)


class TestHaversineDistance:
    """Test distance calculation between coordinates."""
    
    def test_zero_distance_same_point(self):
        """Distance between same point should be 0."""
        coord = Coordinates(lat=-1.9441, lng=30.0619)
        distance = haversine_distance(coord, coord)
        assert distance == pytest.approx(0, abs=0.001)
    
    def test_known_distance_kigali(self):
        """Test known distance within Kigali."""
        # Kigali city center to Kigali airport (approx 8-10 km straight-line)
        city_center = Coordinates(lat=-1.9441, lng=30.0619)
        airport = Coordinates(lat=-1.9686, lng=30.1395)
        distance = haversine_distance(city_center, airport)
        assert 8 <= distance <= 11
    
    def test_longer_distance(self):
        """Test longer distance (Kigali to Butare, ~80 km straight-line)."""
        kigali = Coordinates(lat=-1.9441, lng=30.0619)
        butare = Coordinates(lat=-2.5956, lng=29.7391)
        distance = haversine_distance(kigali, butare)
        assert 75 <= distance <= 85


class TestTransportFeeConfig:
    """Test transport fee configuration."""
    
    def test_default_config(self):
        """Default configuration values."""
        config = TransportFeeConfig()
        assert config.base_fee == Decimal('500')
        assert config.per_km_fee == Decimal('100')
        assert config.per_kg_fee == Decimal('10')
        assert config.min_fee == Decimal('1000')
        assert config.depot_coords.lat == pytest.approx(-1.9441)
        assert config.depot_coords.lng == pytest.approx(30.0619)
    
    def test_custom_config(self):
        """Custom configuration values."""
        config = TransportFeeConfig(
            base_fee=Decimal('1000'),
            per_km_fee=Decimal('200'),
            per_kg_fee=Decimal('20'),
            min_fee=Decimal('2000'),
            depot_coords=Coordinates(lat=-2.0, lng=30.0),
        )
        assert config.base_fee == Decimal('1000')
        assert config.per_km_fee == Decimal('200')
        assert config.per_kg_fee == Decimal('20')
        assert config.min_fee == Decimal('2000')
        assert config.depot_coords.lat == -2.0
        assert config.depot_coords.lng == 30.0


class TestCalculateTransportFee:
    """Test transport fee calculation."""
    
    @pytest.fixture
    def config(self):
        """Standard test configuration."""
        return TransportFeeConfig(
            base_fee=Decimal('500'),
            per_km_fee=Decimal('100'),
            per_kg_fee=Decimal('10'),
            min_fee=Decimal('1000'),
            depot_coords=Coordinates(lat=-1.9441, lng=30.0619),
        )
    
    def test_minimum_fee_applied(self, config):
        """Fee should never be below minimum."""
        # Very small order: BASE (500) + 1kg * 10 = 510, but min is 1000
        fee = calculate_transport_fee(None, Decimal('1'), config)
        assert fee == config.min_fee
    
    def test_base_plus_weight_no_coords(self, config):
        """Without coordinates, only base + weight."""
        # BASE (500) + 50kg * 10 = 1000 (exactly minimum)
        fee = calculate_transport_fee(None, Decimal('50'), config)
        assert fee == Decimal('1000')
        
        # BASE (500) + 100kg * 10 = 1500 (above minimum)
        fee = calculate_transport_fee(None, Decimal('100'), config)
        assert fee == Decimal('1500')
    
    def test_full_calculation_with_coords(self, config):
        """Full calculation: base + distance + weight."""
        # Kitchen 5km from depot
        kitchen_coords = Coordinates(lat=-1.9500, lng=30.1000)
        distance = haversine_distance(kitchen_coords, config.depot_coords)
        
        # BASE (500) + ~5km * 100 + 15kg * 10
        # = 500 + ~500 + 150 = ~1150
        fee = calculate_transport_fee(kitchen_coords, Decimal('15'), config)
        expected = config.base_fee + Decimal(str(distance)) * config.per_km_fee + Decimal('15') * config.per_kg_fee
        assert fee == pytest.approx(expected, abs=1)
        assert fee >= config.min_fee
    
    def test_heavy_order_nearby(self, config):
        """Heavy order close to depot."""
        # Very close (< 1km)
        kitchen_coords = Coordinates(lat=-1.9450, lng=30.0620)
        
        # BASE (500) + ~0.1km * 100 + 100kg * 10
        # = 500 + ~10 + 1000 = ~1510
        fee = calculate_transport_fee(kitchen_coords, Decimal('100'), config)
        assert fee >= Decimal('1500')  # Mostly weight
        assert fee < Decimal('1600')
    
    def test_light_order_far(self, config):
        """Light order far from depot."""
        # Far away (~50km)
        kitchen_coords = Coordinates(lat=-2.4000, lng=30.0000)
        
        # BASE (500) + ~50km * 100 + 5kg * 10
        # = 500 + ~5000 + 50 = ~5550
        fee = calculate_transport_fee(kitchen_coords, Decimal('5'), config)
        assert fee >= Decimal('5000')  # Mostly distance
        assert fee < Decimal('6000')
    
    def test_zero_weight(self, config):
        """Zero weight order (edge case)."""
        kitchen_coords = Coordinates(lat=-1.9500, lng=30.1000)
        
        # BASE (500) + ~5km * 100 + 0kg * 10 = ~1000
        fee = calculate_transport_fee(kitchen_coords, Decimal('0'), config)
        assert fee >= config.min_fee


class TestEstimateOrderWeight:
    """Test order weight estimation."""
    
    def test_default_avg_weight(self):
        """Default 2kg per item."""
        weight = estimate_order_weight(10)
        assert weight == Decimal('20')
    
    def test_custom_avg_weight(self):
        """Custom average weight."""
        weight = estimate_order_weight(5, avg_item_weight_kg=Decimal('3.5'))
        assert weight == Decimal('17.5')
    
    def test_single_item(self):
        """Single item."""
        weight = estimate_order_weight(1)
        assert weight == Decimal('2')
    
    def test_zero_items(self):
        """Zero items (edge case)."""
        weight = estimate_order_weight(0)
        assert weight == Decimal('0')


class TestIntegrationScenarios:
    """Integration tests with realistic scenarios."""
    
    @pytest.fixture
    def config(self):
        """Standard test configuration."""
        return TransportFeeConfig()
    
    def test_typical_urban_delivery(self, config):
        """Typical delivery within Kigali."""
        # 3km from depot, 20kg order
        kitchen_coords = Coordinates(lat=-1.9600, lng=30.0800)
        fee = calculate_transport_fee(kitchen_coords, Decimal('20'), config)
        
        # BASE (500) + ~3km * 100 + 20kg * 10
        # = 500 + 300 + 200 = 1000 (at minimum)
        assert fee >= Decimal('1000')
        assert fee <= Decimal('1200')
    
    def test_rural_delivery(self, config):
        """Rural delivery far from depot."""
        # 80km from depot, 50kg order
        kitchen_coords = Coordinates(lat=-2.8000, lng=29.5000)
        fee = calculate_transport_fee(kitchen_coords, Decimal('50'), config)
        
        # BASE (500) + ~125km * 100 + 50kg * 10
        # = 500 + 12500 + 500 = 13500
        assert fee >= Decimal('12000')
        assert fee <= Decimal('14000')
    
    def test_bulk_order_nearby(self, config):
        """Bulk order close to depot."""
        # 1km from depot, 200kg order
        kitchen_coords = Coordinates(lat=-1.9500, lng=30.0700)
        fee = calculate_transport_fee(kitchen_coords, Decimal('200'), config)
        
        # BASE (500) + ~1km * 100 + 200kg * 10
        # = 500 + 100 + 2000 = 2600
        assert fee >= Decimal('2500')
        assert fee <= Decimal('2800')
    
    def test_minimum_order(self, config):
        """Very small order (should hit minimum fee)."""
        # 0.5km from depot, 2kg order
        kitchen_coords = Coordinates(lat=-1.9480, lng=30.0650)
        fee = calculate_transport_fee(kitchen_coords, Decimal('2'), config)
        
        # BASE (500) + ~0.5km * 100 + 2kg * 10
        # = 500 + 50 + 20 = 570 (below minimum)
        assert fee == config.min_fee
