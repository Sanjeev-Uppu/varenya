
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
    LessonResource,
    StorageAsset,
)
from app.schemas import ProfileOut, ProfileUpdate, ProgressIn
from app.services.storage import create_signed_url
from app.api.v1.public import card
from app.services.bunny import generate_bunny_playback_url


router = APIRouter(prefix="/me", tags=["student"])


# --------------------------------------------------
# PROFILE
# --------------------------------------------------

def profile_out(p: Profile) -> ProfileOut:
    return ProfileOut(
        id=p.id,
        email=p.email,
        full_name=p.full_name,
        avatar_url=p.avatar_url,
        phone=p.phone,
        roles=[r.role.value for r in p.roles],
    )


@router.get("", response_model=ProfileOut)
async def me(
    user: Profile = Depends(current_user),
):
    return profile_out(user)


@router.patch("", response_model=ProfileOut)
async def update_me(
    body: ProfileUpdate,
    user: Profile = Depends(current_user),
):
    for key, value in body.model_dump(exclude_unset=True).items():
        setattr(user, key, value)

    return profile_out(user)


# --------------------------------------------------
# ENROLLMENT AND ACCESS HELPERS
# --------------------------------------------------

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


def _can_access_lesson(
    lesson: Lesson,
    module: Module,
    has_full_access: bool,
) -> bool:
    """
    Access is granted when:
    1. Student has an active enrollment.
    2. The module is unlocked.
    3. The individual lesson is marked as a preview.
    """
    return (
        has_full_access
        or not module.is_locked
        or lesson.is_preview
    )


async def _get_course(
    db: AsyncSession,
    slug: str,
):
    result = await db.execute(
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

    return result.unique().scalar_one_or_none()


async def _get_lesson_context(
    db: AsyncSession,
    lesson_id: uuid.UUID,
):
    lesson = await db.get(Lesson, lesson_id)

    if not lesson:
        raise HTTPException(
            status_code=404,
            detail="Lesson not found",
        )

    module = await db.get(Module, lesson.module_id)

    if not module:
        raise HTTPException(
            status_code=404,
            detail="Module not found",
        )

    course = await db.get(Course, module.course_id)

    if (
        not course
        or course.deleted_at is not None
        or course.status != CourseStatus.published
    ):
        raise HTTPException(
            status_code=404,
            detail="Course not found",
        )

    return lesson, module, course


# --------------------------------------------------
# BUNNY VIDEO PLAYBACK
# --------------------------------------------------

@router.get("/lessons/{lesson_id}/playback")
async def get_lesson_playback(
    lesson_id: uuid.UUID,
    user: Profile = Depends(current_user),
    db: AsyncSession = Depends(get_db),
):
    lesson, module, course = await _get_lesson_context(
        db,
        lesson_id,
    )

    enrollment = await _get_enrollment(
        db,
        user.id,
        course.id,
    )

    has_full_access = enrollment is not None

    if not _can_access_lesson(
        lesson,
        module,
        has_full_access,
    ):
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


# --------------------------------------------------
# STUDENT PURCHASED COURSES
# --------------------------------------------------

@router.get("/courses")
async def my_courses(
    user: Profile = Depends(current_user),
    db: AsyncSession = Depends(get_db),
):
    rows = (
        await db.execute(
            select(Course, Enrollment)
            .join(
                Enrollment,
                Enrollment.course_id == Course.id,
            )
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


# --------------------------------------------------
# STUDENT LEARNING CURRICULUM
# --------------------------------------------------

@router.get("/courses/{slug}/learn")
async def learn(
    slug: str,
    user: Profile = Depends(current_user),
    db: AsyncSession = Depends(get_db),
):
    course = await _get_course(db, slug)

    if not course:
        raise HTTPException(
            status_code=404,
            detail="Course not found",
        )

    enrollment = await _get_enrollment(
        db,
        user.id,
        course.id,
    )

    has_full_access = enrollment is not None

    # Unenrolled students need at least one accessible lesson.
    # An unlocked module or an individual preview lesson grants access.
    if not has_full_access and not any(
        _can_access_lesson(lesson, module, False)
        for module in course.modules
        for lesson in module.lessons
    ):
        raise HTTPException(
            status_code=403,
            detail="Purchase this course to access its learning content",
        )

    # Collect only lesson IDs belonging to this course.
    lesson_ids = [
        lesson.id
        for module in course.modules
        for lesson in module.lessons
    ]

    progress = {}

    if lesson_ids:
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
            lesson_progress = progress.get(lesson.id)

            can_access = _can_access_lesson(
                lesson,
                module,
                has_full_access,
            )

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
                        if lesson_progress
                        else 0
                    ),
                    "completed": (
                        lesson_progress.completed
                        if lesson_progress
                        else False
                    ),
                }
            else:
                # Keep the lesson title visible, but hide protected content.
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

        modules_out.append(
            {
                "id": module.id,
                "title": module.title,
                "sort_order": module.sort_order,
                "is_locked": (
                    module.is_locked and not has_full_access
                ),
                "lessons": lessons_out,
            }
        )

    return {
        "id": course.id,
        "title": course.title,
        "has_full_access": has_full_access,
        "modules": modules_out,
    }


# --------------------------------------------------
# SAVE LESSON PROGRESS
# --------------------------------------------------

@router.put("/lessons/{lesson_id}/progress")
async def save_progress(
    lesson_id: uuid.UUID,
    body: ProgressIn,
    user: Profile = Depends(current_user),
    db: AsyncSession = Depends(get_db),
):
    lesson, module, course = await _get_lesson_context(
        db,
        lesson_id,
    )

    enrollment = await _get_enrollment(
        db,
        user.id,
        course.id,
    )

    has_full_access = enrollment is not None

    if not _can_access_lesson(
        lesson,
        module,
        has_full_access,
    ):
        raise HTTPException(
            status_code=403,
            detail="Purchase this course to access this lesson",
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


# --------------------------------------------------
# SECURE LESSON RESOURCE ACCESS
# --------------------------------------------------

LESSON_RESOURCE_BUCKET = "lesson-resources"


@router.get("/lesson-resources/{resource_id}/download")
async def get_lesson_resource_download(
    resource_id: uuid.UUID,
    user: Profile = Depends(current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(LessonResource, StorageAsset)
        .join(
            StorageAsset,
            StorageAsset.id == LessonResource.asset_id,
        )
        .where(
            LessonResource.id == resource_id,
            StorageAsset.deleted_at.is_(None),
            StorageAsset.status == "ready",
        )
    )

    row = result.first()

    if not row:
        raise HTTPException(
            status_code=404,
            detail="Lesson resource not found.",
        )

    resource, asset = row

    lesson, module, course = await _get_lesson_context(
        db,
        resource.lesson_id,
    )

    enrollment = await _get_enrollment(
        db,
        user.id,
        course.id,
    )

    has_full_access = enrollment is not None

    if not _can_access_lesson(
        lesson,
        module,
        has_full_access,
    ):
        raise HTTPException(
            status_code=403,
            detail="Purchase this course to access this resource.",
        )

    signed_url = await create_signed_url(
        bucket=LESSON_RESOURCE_BUCKET,
        object_key=asset.object_key,
        expires_in=300,
    )

    return {
        "url": signed_url,
        "filename": asset.filename,
        "content_type": asset.content_type,
    }
