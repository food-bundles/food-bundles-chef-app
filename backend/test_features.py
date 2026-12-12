#!/usr/bin/env python3
"""Quick test script to verify features endpoint persistence."""

import asyncio
import sys

from app.core.database import async_session
from app.modules.kitchens.models import Kitchen
from sqlalchemy import select


async def test_features():
    """Test that features are persisted correctly."""
    async with async_session() as db:
        # Get the first kitchen
        result = await db.execute(select(Kitchen).limit(1))
        kitchen = result.scalar_one_or_none()

        if not kitchen:
            print("❌ No kitchens found in database")
            return False

        print(f"✓ Found kitchen: {kitchen.name} ({kitchen.id})")
        print(f"  Current features: {kitchen.features}")

        # Test: Set commands to False
        kitchen.features = {**kitchen.features, "commands": False}
        await db.commit()
        await db.refresh(kitchen)

        print(f"  After setting commands=False: {kitchen.features}")

        if kitchen.features.get("commands") is False:
            print("✓ Feature persisted correctly")
            return True
        else:
            print(f"❌ Feature NOT persisted! Got: {kitchen.features.get('commands')}")
            return False


if __name__ == "__main__":
    success = asyncio.run(test_features())
    sys.exit(0 if success else 1)
