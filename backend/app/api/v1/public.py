 
import uuid

import time
from collections import defaultdict
from decimal import Decimal
from fastapi import BackgroundTasks
from app.services.email import send_contact_email
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload
from app.core.deps import optional_current_user
from app.services.bunny import generate_bunny_playback_url
from app.core.db import get_db
from app.models import (
    FAQ,
    Category,
    ContactSubmission,
    Course,
    CourseStatus,
    Enrollment,
    HomepageSection,
    Level,
    Lesson,
    LessonProgress,
    Module,
    Profile,
    Testimonial,
)
from app.schemas import (
    CategoryOut,
    ContactIn,
    CourseCard,
    CourseDetail,
    FAQOut,
    Page,
    SectionOut,
    TestimonialOut,
)

router = APIRouter(tags=["public"])

_hits: dict[str, list[float]] = defaultdict(list)


def card(c: Course) -> CourseCard:
    out = CourseCard.model_validate(c)
    out.module_count = len(c.modules)
    return out


def detail(c: Course) -> CourseDetail:
    out = CourseDetail.model_validate(c)
    out.module_count = len(c.modules)

    for m_out, module in zip(out.modules, c.modules):
        for l_out, lesson in zip(m_out.lessons, module.lessons):
            l_out.has_video = bool(lesson.video_id)

            # Public visitors never see lesson text/video IDs of paid lessons.
            if not lesson.is_preview:
                l_out.description = ""

    return out


@router.get("/courses", response_model=Page[CourseCard])
async def list_courses(
    q: str | None = None,
    category: str | None = None,
    level: Level | None = None,
    min_price: Decimal | None = Query(None, ge=0),
    max_price: Decimal | None = Query(None, ge=0),
    sort: str = Query(
        "order",
        pattern="^(order|popular|newest|price_asc|price_desc)$",
    ),
    page: int = Query(1, ge=1),
    page_size: int = Query(12, ge=1, le=50),
    db: AsyncSession = Depends(get_db),
):
    # Public API must ALWAYS return published courses.
    # Draft courses are only accessible through protected admin APIs.
    stmt = select(Course).where(
        Course.status == CourseStatus.published,
        Course.deleted_at.is_(None),
    )

    if q:
        stmt = stmt.where(
            Course.title.ilike(f"%{q}%")
            | Course.short_description.ilike(f"%{q}%")
        )

    if category:
        stmt = stmt.join(
            Category,
            Course.category_id == Category.id,
        ).where(Category.slug == category)

    if level:
        stmt = stmt.where(Course.level == level)

    effective_price = func.coalesce(
        Course.discount_price,
        Course.price,
    )

    if min_price is not None:
        stmt = stmt.where(effective_price >= min_price)

    if max_price is not None:
        stmt = stmt.where(effective_price <= max_price)

    ordering = {
        "order": (Course.sort_order, Course.created_at),
        "popular": (Course.enrollment_count.desc(),),
        "newest": (Course.created_at.desc(),),
        "price_asc": (effective_price.asc(),),
        "price_desc": (effective_price.desc(),),
    }[sort]

    total = await db.scalar(
        select(func.count()).select_from(
            stmt.order_by(None).subquery()
        )
    )

    rows = (
        await db.execute(
            stmt.options(
                selectinload(Course.modules)
            )
            .order_by(*ordering)
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    ).unique().scalars().all()

    return Page(
        items=[card(course) for course in rows],
        total=total or 0,
        page=page,
        page_size=page_size,
    )


@router.get("/courses/{slug}", response_model=CourseDetail)
async def course_detail(
    slug: str,
    db: AsyncSession = Depends(get_db),
):
    course = (
        await db.execute(
            select(Course)
            .where(
                Course.slug == slug,
                Course.status == CourseStatus.published,
                Course.deleted_at.is_(None),
            )
            .options(
                selectinload(Course.modules).selectinload(Module.lessons)
            )
        )
    ).unique().scalar_one_or_none()

    if not course:
        raise HTTPException(404, "Course not found")

    return detail(course)

@router.get("/courses/{slug}/learn")
async def public_course_learning(
    slug: str,
    user: Profile | None = Depends(optional_current_user),
    db: AsyncSession = Depends(get_db),
):
    course = (
        await db.execute(
            select(Course)
            .where(
                Course.slug == slug,
                Course.status == CourseStatus.published,
                Course.deleted_at.is_(None),
            )
            .options(
                selectinload(Course.modules)
                .selectinload(Module.lessons)
                .selectinload(Lesson.resources)
            )
        )
    ).unique().scalar_one_or_none()

    if not course:
        raise HTTPException(404, "Course not found")

    has_full_access = False

    if user:
        enrollment = await db.scalar(
            select(Enrollment).where(
                Enrollment.user_id == user.id,
                Enrollment.course_id == course.id,
                Enrollment.is_active.is_(True),
            )
        )
        has_full_access = enrollment is not None

    lesson_ids = [
        lesson.id
        for module in course.modules
        for lesson in module.lessons
    ]

    progress = {}

    if user and lesson_ids:
        progress_rows = (
            await db.scalars(
                select(LessonProgress).where(
                    LessonProgress.user_id == user.id,
                    LessonProgress.lesson_id.in_(lesson_ids),
                )
            )
        ).all()

        progress = {
            item.lesson_id: item
            for item in progress_rows
        }

    modules_out = []

    for module in sorted(
        course.modules,
        key=lambda item: item.sort_order,
    ):
        lessons_out = []

        for lesson in sorted(
            module.lessons,
            key=lambda item: item.sort_order,
        ):
            can_access = (
                has_full_access
                or not module.is_locked
                or lesson.is_preview
            )

            lesson_progress = progress.get(lesson.id)

            if can_access:
                lesson_data = {
                    "id": lesson.id,
                    "title": lesson.title,
                    "description": lesson.description,
                    "has_video": bool(lesson.video_id),
                    "duration_seconds": lesson.duration_seconds,
                    "is_preview": lesson.is_preview,
                    "is_locked": False,
                    "resources": [
                        {
                            "id": resource.id,
                            "title": resource.title,
                        }
                        for resource in lesson.resources
                    ],
                    "position_seconds": (
                        lesson_progress.position_seconds
                        if lesson_progress else 0
                    ),
                    "completed": (
                        lesson_progress.completed
                        if lesson_progress else False
                    ),
                }
            else:
                lesson_data = {
                    "id": lesson.id,
                    "title": lesson.title,
                    "description": None,
                    "has_video": False,
                    "duration_seconds": lesson.duration_seconds,
                    "is_preview": lesson.is_preview,
                    "is_locked": True,
                    "resources": [],
                    "position_seconds": 0,
                    "completed": False,
                }

            lessons_out.append(lesson_data)

        modules_out.append({
            "id": module.id,
            "title": module.title,
            "sort_order": module.sort_order,
            "is_locked": module.is_locked and not has_full_access,
            "lessons": lessons_out,
        })

    return {
        "id": course.id,
        "title": course.title,
        "has_full_access": has_full_access,
        "modules": modules_out,
    }


@router.get("/lessons/{lesson_id}/playback")
async def public_lesson_playback(
    lesson_id: uuid.UUID,
    user: Profile | None = Depends(optional_current_user),
    db: AsyncSession = Depends(get_db),
):
    lesson = await db.get(Lesson, lesson_id)

    if not lesson:
        raise HTTPException(404, "Lesson not found")

    module = await db.get(Module, lesson.module_id)

    if not module:
        raise HTTPException(404, "Module not found")

    course = await db.get(Course, module.course_id)

    if (
        not course
        or course.status != CourseStatus.published
        or course.deleted_at is not None
    ):
        raise HTTPException(404, "Course not found")

    has_full_access = False

    if user:
        enrollment = await db.scalar(
            select(Enrollment).where(
                Enrollment.user_id == user.id,
                Enrollment.course_id == course.id,
                Enrollment.is_active.is_(True),
            )
        )
        has_full_access = enrollment is not None

    can_access = (
        has_full_access
        or not module.is_locked
        or lesson.is_preview
    )

    if not can_access:
        raise HTTPException(
            status_code=403,
            detail="Purchase this course to access this lesson",
        )

    if not lesson.video_id:
        raise HTTPException(
            status_code=404,
            detail="No video is available for this lesson",
        )

    return generate_bunny_playback_url(lesson.video_id)
@router.get("/categories", response_model=list[CategoryOut])
async def categories(
    db: AsyncSession = Depends(get_db),
):
    return (
        await db.scalars(
            select(Category).order_by(
                Category.sort_order,
                Category.name,
            )
        )
    ).all()


@router.get("/testimonials", response_model=list[TestimonialOut])
async def testimonials(
    db: AsyncSession = Depends(get_db),
):
    return (
        await db.scalars(
            select(Testimonial)
            .where(Testimonial.is_published.is_(True))
            .order_by(Testimonial.sort_order)
        )
    ).all()


@router.get("/faqs", response_model=list[FAQOut])
async def faqs(
    course_id: str | None = None,
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        select(FAQ)
        .where(FAQ.is_published.is_(True))
        .order_by(FAQ.sort_order)
    )

    if course_id:
        stmt = stmt.where(FAQ.course_id == course_id)
    else:
        stmt = stmt.where(FAQ.course_id.is_(None))

    return (await db.scalars(stmt)).all()


@router.get("/content", response_model=list[SectionOut])
async def content(
    db: AsyncSession = Depends(get_db),
):
    return (
        await db.scalars(
            select(HomepageSection)
            .where(HomepageSection.is_visible.is_(True))
            .order_by(HomepageSection.sort_order)
        )
    ).all()


@router.post("/contact", status_code=201)
async def contact(
    body: ContactIn,
    request: Request,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
):
    ip = request.client.host if request.client else "unknown"
    now = time.time()

    _hits[ip] = [
        timestamp
        for timestamp in _hits[ip]
        if now - timestamp < 3600
    ]

    if len(_hits[ip]) >= 5:
        raise HTTPException(
            429,
            "Too many messages. Please try again later.",
        )

    _hits[ip].append(now)

    if body.website:
        return {"status": "received"}

    # Save the contact submission in the database.
    db.add(
        ContactSubmission(
            name=body.name,
            email=body.email,
            subject=body.subject,
            message=body.message,
            ip=ip,
        )
    )

    # Send the email in the background.
    background_tasks.add_task(
        send_contact_email,
        body.name,
        body.email,
        body.subject,
        body.message,
    )

    return {"status": "received"}
