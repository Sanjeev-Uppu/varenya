
"""Idempotent starter content. Run: python -m app.seed
Creates two published courses without prices or lesson content,
plus neutral CMS placeholders to edit in the admin.
"""
import asyncio

from sqlalchemy import select

from app.core.db import SessionLocal
from app.models import Category, Course, CourseStatus, HomepageSection


COURSES = [
    ("content-creation", "Content Creation Course", 0),
    ("digital-marketing", "Digital Marketing Course", 1),
]

SECTIONS = {
    "brand": {"name": "Varenya Creators", "tagline": ""},
    "hero": {
        "headline": "",
        "subheadline": "",
        "primary_cta": "Explore courses",
        "secondary_cta": "Learn more",
    },
    "about": {
        "who_we_are": "",
        "mission": "",
        "vision": "",
        "what_we_do": "",
        "philosophy": "",
        "values": [],
        "why_us": [],
    },
    "contact_info": {
        "email": "",
        "phone": "",
        "address": "",
        "socials": {},
    },
    "footer": {"blurb": ""},
}


async def run():
    async with SessionLocal() as db:
        cat = await db.scalar(
            select(Category).where(Category.slug == "marketing-creative")
        )

        if not cat:
            cat = Category(
                name="Marketing & Creative",
                slug="marketing-creative",
            )
            db.add(cat)
            await db.flush()

        for slug, title, order in COURSES:
            course = await db.scalar(
                select(Course).where(Course.slug == slug)
            )

            if not course:
                course = Course(
                    slug=slug,
                    title=title,
                    category_id=cat.id,
                    sort_order=order,
                    status=CourseStatus.published,
                )
                db.add(course)
            else:
                # Update only the fields controlled by this seed.
                course.title = title
                course.category_id = cat.id
                course.sort_order = order
                course.status = CourseStatus.published

        for index, (key, content) in enumerate(SECTIONS.items()):
            if not await db.get(HomepageSection, key):
                db.add(
                    HomepageSection(
                        key=key,
                        content=content,
                        sort_order=index,
                    )
                )

        await db.commit()

    print("Seed complete.")


if __name__ == "__main__":
    asyncio.run(run())
