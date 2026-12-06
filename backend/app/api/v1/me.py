
import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select, func
from sqlalchemy.orm import selectinload
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import get_db
from app.core.deps import current_user
from app.models import (
    Course,
    CourseStatus,
    Enrollment,
    Lesson,
    LessonProgress,
    Module,
    Profile,
)
from app.schemas import ProfileOut, ProfileUpdate, ProgressIn
from app.api.v1.public import card
from app.services.bunny import generate_bunny_playback_url

router = APIRouter(prefix="/me", tags=["student"])


def profile_out(p: Profile) -> ProfileOut:
    return ProfileOut(
        id=p.id,
        email=p.email,
        full_name=p.full_name,
        avatar_url=p.avatar_url,
        phone=p.phone,
        roles=[r.role.value for r in p.roles],
    )


@router.get("/lessons/{lesson_id}/playback")
async def get_lesson_playback(
    lesson_id: uuid.UUID,
    user: Profile = Depends(current_user),
    db: AsyncSession = Depends(get_db),
):
    # Find the requested lesson.
    lesson = await db.get(Lesson, lesson_id)

    if not lesson:
        raise HTTPException(404, "Lesson not found")

    # Find its module.
    module = await db.get(Module, lesson.module_id)

    if not module:
        raise HTTPException(404, "Module not found")

    # Find its course.
    course = await db.get(Course, module.course_id)

    if (
        not course
        or course.deleted_at is not None
        or course.status != CourseStatus.published
    ):
        raise HTTPException(404, "Course not found")

    # Check whether the student purchased the course.
    enrollment = await _get_enrollment(
        db,
        user.id,
        course.id,
    )

    # Unpurchased students can only access unlocked modules.
    if not enrollment and module.is_locked:
        raise HTTPException(
            status_code=403,
            detail="Purchase this course to access this lesson",
        )

    if not lesson.video_id:
        raise HTTPException(
            status_code=404,
            detail="No video is available for this lesson",
        )

    # Generate a short-lived signed Bunny embed URL.
    return generate_bunny_playback_url(lesson.video_id)


@router.get("", response_model=ProfileOut)
async def me(user: Profile = Depends(current_user)):
    return profile_out(user)


@router.patch("", response_model=ProfileOut)
async def update_me(
    body: ProfileUpdate,
    user: Profile = Depends(current_user),
):
    for key, value in body.model_dump(exclude_unset=True).items():
        setattr(user, key, value)

    return profile_out(user)


async def _get_enrollment(
    db: AsyncSession,
    user_id: uuid.UUID,
    course_id: uuid.UUID,
):
    return await db.scalar(
        select(Enrollment).where(
            Enrollment.user_id == user_id,
            Enrollment.course_id == course_id,
            Enrollment.is_active.is_(True),
        )
    )


async def _get_course(
    db: AsyncSession,
    slug: str,
):
    return (
        await db.execute(
            select(Course)
            .where(
                Course.slug == slug,
                Course.deleted_at.is_(None),
                Course.status == CourseStatus.published,
            )
            .options(
                selectinload(Course.modules)
                .selectinload(Module.lessons)
                .selectinload(Lesson.resources)
            )
        )
    ).unique().scalar_one_or_none()


@router.get("/courses")
async def my_courses(
    user: Profile = Depends(current_user),
    db: AsyncSession = Depends(get_db),
):
    rows = (
        await db.execute(
            select(Course, Enrollment)
            .join(Enrollment, Enrollment.course_id == Course.id)
            .where(
                Enrollment.user_id == user.id,
                Enrollment.is_active.is_(True),
                Course.deleted_at.is_(None),
                Course.status == CourseStatus.published,
            )
            .options(
                selectinload(Course.modules)
                .selectinload(Module.lessons)
            )
        )
    ).unique().all()

    out = []

    for course, enrollment in rows:
        lesson_ids = [
            lesson.id
            for module in course.modules
            for lesson in module.lessons
        ]

        completed = 0

        if lesson_ids:
            completed = (
                await db.scalar(
                    select(func.count())
                    .select_from(LessonProgress)
                    .where(
                        LessonProgress.user_id == user.id,
                        LessonProgress.lesson_id.in_(lesson_ids),
                        LessonProgress.completed.is_(True),
                    )
                )
                or 0
            )

        out.append(
            {
                "course": card(course),
                "lessons_total": len(lesson_ids),
                "lessons_completed": completed,
                "enrolled_at": enrollment.created_at,
                "completed_at": enrollment.completed_at,
            }
        )

    return out


@router.get("/courses/{slug}/learn")
async def learn(
    slug: str,
    user: Profile = Depends(current_user),
    db: AsyncSession = Depends(get_db),
):
    course = await _get_course(db, slug)

    if not course:
        raise HTTPException(404, "Course not found")

    enrollment = await _get_enrollment(
        db,
        user.id,
        course.id,
    )

    has_full_access = enrollment is not None

    # If the student has not purchased the course,
    # check whether at least one module is unlocked.
    if not has_full_access and not any(
        not module.is_locked for module in course.modules
    ):
        raise HTTPException(
            403,
            "Purchase this course to access its learning content",
        )

    progress_rows = (
        await db.scalars(
            select(LessonProgress).where(
                LessonProgress.user_id == user.id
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
        # Hide locked modules completely from unpaid students.
        if module.is_locked and not has_full_access:
            continue

        lessons_out = []

        for lesson in sorted(
            module.lessons,
            key=lambda item: item.sort_order,
        ):
            lesson_progress = progress.get(lesson.id)

            lessons_out.append(
                {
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
                        if lesson_progress
                        else 0
                    ),
                    "completed": (
                        lesson_progress.completed
                        if lesson_progress
                        else False
                    ),
                }
            )

        modules_out.append(
            {
                "id": module.id,
                "title": module.title,
                "sort_order": module.sort_order,
                "is_locked": module.is_locked,
                "lessons": lessons_out,
            }
        )

    return {
        "id": course.id,
        "title": course.title,
        "has_full_access": has_full_access,
        "modules": modules_out,
    }


@router.put("/lessons/{lesson_id}/progress")
async def save_progress(
    lesson_id: uuid.UUID,
    body: ProgressIn,
    user: Profile = Depends(current_user),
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
        or course.deleted_at is not None
        or course.status != CourseStatus.published
    ):
        raise HTTPException(404, "Course not found")

    enrollment = await _get_enrollment(
        db,
        user.id,
        course.id,
    )

    # Unpurchased students cannot access lessons
    # inside locked modules.
    if not enrollment and module.is_locked:
        raise HTTPException(
            403,
            "Purchase this course to access this module",
        )

    progress = await db.scalar(
        select(LessonProgress).where(
            LessonProgress.user_id == user.id,
            LessonProgress.lesson_id == lesson_id,
        )
    )

    if not progress:
        progress = LessonProgress(
            user_id=user.id,
            lesson_id=lesson_id,
        )
        db.add(progress)

    progress.position_seconds = body.position_seconds

    if body.completed is not None:
        progress.completed = body.completed

    await db.flush()

    return {
        "position_seconds": progress.position_seconds,
        "completed": bool(progress.completed),
    }
