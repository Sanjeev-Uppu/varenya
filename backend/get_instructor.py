
import asyncio
from sqlalchemy import select
from app.core.db import SessionLocal
from app.models import Instructor, Profile

ADMIN_EMAIL = "uppusanjeev2005@gmail.com"

async def main():
    async with SessionLocal() as db:
        # Check if instructor already exists
        result = await db.execute(select(Instructor))
        instructor = result.scalars().first()

        if instructor:
            print("Instructor already exists")
            print("ID:", instructor.id)
            print("Name:", instructor.name)
            return

        # Find admin profile
        result = await db.execute(
            select(Profile).where(Profile.email == ADMIN_EMAIL)
        )
        profile = result.scalar_one_or_none()

        if not profile:
            print("Admin profile not found. Log in to Varenya first.")
            return

        instructor = Instructor(
            profile_id=profile.id,
            name="Sanjeev Uppu",
            bio="Digital marketing educator and content creator.",
            photo_url=None,
        )

        db.add(instructor)
        await db.commit()
        await db.refresh(instructor)

        print("Instructor created successfully")
        print("ID:", instructor.id)
        print("Name:", instructor.name)

asyncio.run(main())
