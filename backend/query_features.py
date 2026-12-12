import asyncio

from app.core.database import engine
from sqlalchemy import text


async def query():
    async with engine.connect() as conn:
        result = await conn.execute(text("SELECT id, name, features FROM kitchens LIMIT 1"))
        row = result.first()
        if row:
            print(f"Kitchen: {row[1]}")
            print(f"Features: {row[2]}")
        else:
            print("No kitchens found")


asyncio.run(query())
