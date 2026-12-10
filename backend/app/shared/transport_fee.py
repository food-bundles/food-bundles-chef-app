"""
Transport fee calculation for Food Bundles deliveries (Phase 6).

Formula: max(MIN, BASE + PER_KM × distance + PER_KG × weight)

Configuration via environment variables:
- TRANSPORT_FEE_BASE: Base fee in RWF (default: 500)
- TRANSPORT_FEE_PER_KM: Fee per kilometer (default: 100)
- TRANSPORT_FEE_PER_KG: Fee per kilogram (default: 10)
- TRANSPORT_FEE_MIN: Minimum fee (default: 1000)
- FB_DEPOT_LAT: Food Bundles depot latitude (default: Kigali)
- FB_DEPOT_LNG: Food Bundles depot longitude (default: Kigali)
"""
from __future__ import annotations

import math
from dataclasses import dataclass
from decimal import Decimal
from typing import NamedTuple


class Coordinates(NamedTuple):
    """Geographic coordinates."""
    lat: float
    lng: float


@dataclass
class TransportFeeConfig:
    """Transport fee calculation configuration."""
    
    base_fee: Decimal = Decimal('500')      # Base delivery fee (RWF)
    per_km_fee: Decimal = Decimal('100')    # Fee per kilometer
    per_kg_fee: Decimal = Decimal('10')     # Fee per kilogram
    min_fee: Decimal = Decimal('1000')      # Minimum fee
    depot_coords: Coordinates = Coordinates(lat=-1.9441, lng=30.0619)  # Kigali city center
    
    @classmethod
    def from_env(cls) -> TransportFeeConfig:
        """Load configuration from environment variables."""
        import os
        
        return cls(
            base_fee=Decimal(os.getenv('TRANSPORT_FEE_BASE', '500')),
            per_km_fee=Decimal(os.getenv('TRANSPORT_FEE_PER_KM', '100')),
            per_kg_fee=Decimal(os.getenv('TRANSPORT_FEE_PER_KG', '10')),
            min_fee=Decimal(os.getenv('TRANSPORT_FEE_MIN', '1000')),
            depot_coords=Coordinates(
                lat=float(os.getenv('FB_DEPOT_LAT', '-1.9441')),
                lng=float(os.getenv('FB_DEPOT_LNG', '30.0619')),
            ),
        )


def haversine_distance(coord1: Coordinates, coord2: Coordinates) -> float:
    """
    Calculate straight-line distance between two coordinates using Haversine formula.
    
    Args:
        coord1: First coordinate (lat, lng)
        coord2: Second coordinate (lat, lng)
        
    Returns:
        Distance in kilometers
    """
    # Earth radius in kilometers
    R = 6371.0
    
    # Convert to radians
    lat1, lng1 = math.radians(coord1.lat), math.radians(coord1.lng)
    lat2, lng2 = math.radians(coord2.lat), math.radians(coord2.lng)
    
    # Haversine formula
    dlat = lat2 - lat1
    dlng = lng2 - lng1
    a = math.sin(dlat / 2)**2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlng / 2)**2
    c = 2 * math.asin(math.sqrt(a))
    
    return R * c


def calculate_transport_fee(
    kitchen_coords: Coordinates | None,
    total_weight_kg: Decimal,
    config: TransportFeeConfig | None = None,
) -> Decimal:
    """
    Calculate transport fee for delivery from FB depot to kitchen.
    
    Args:
        kitchen_coords: Kitchen coordinates (lat, lng). If None, uses base + weight only.
        total_weight_kg: Total order weight in kilograms
        config: Configuration (uses defaults if None)
        
    Returns:
        Transport fee in RWF (always >= min_fee)
    """
    if config is None:
        config = TransportFeeConfig()
    
    # Start with base fee
    fee = config.base_fee
    
    # Add distance component if kitchen coords available
    if kitchen_coords is not None:
        distance_km = haversine_distance(kitchen_coords, config.depot_coords)
        fee += config.per_km_fee * Decimal(str(distance_km))
    
    # Add weight component
    fee += config.per_kg_fee * total_weight_kg
    
    # Apply minimum fee
    return max(fee, config.min_fee)


def estimate_order_weight(item_count: int, avg_item_weight_kg: Decimal = Decimal('2.0')) -> Decimal:
    """
    Estimate total order weight when individual weights not available.
    
    Args:
        item_count: Number of items in the order
        avg_item_weight_kg: Average weight per item (default: 2kg)
        
    Returns:
        Estimated total weight in kg
    """
    return Decimal(str(item_count)) * avg_item_weight_kg
