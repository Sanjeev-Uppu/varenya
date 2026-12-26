
import logging
import re
import uuid
from pathlib import Path
from urllib.parse import quote

from fastapi import APIRouter, Body, Depends, File, Form, HTTPException, Query, UploadFile, status
import httpx
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.v1.public import card
from app.core.config import get_settings
from app.core.db import get_db, utcnow
from app.core.deps import require_admin
from app.models import (
    FAQ,
    Category,
    ContactSubmission,
    Course,
    CourseStatus,
    Enrollment,
    HomepageSection,
    Lesson,
    Module,
    Payment,
    PaymentStatus,
    Profile,
    Role,
    UserRole,
    StorageAsset,
    LessonResource,
    UploadSession,
    Testimonial,
)
from app.schemas import (
    AdminCourseDetail,
    CategoryIn,
    CategoryOut,
    CourseCard,
    CourseIn,
    CourseUpdate,
    FAQIn,
    FAQOut,
    LessonIn,
    ModuleIn,
    ModuleUpdate,
    Page,
    ReorderIn,
    SectionIn,
    SectionOut,
    TestimonialIn,
    TestimonialOut,
)
from app.services.audit import audit
from app.services.bunny import create_and_upload_bunny_video
from app.services.storage import upload_file, delete_file, _storage_config
from app.services.upload_manager import (
    create_upload_session,
    mark_upload_started,
    complete_upload_session,
    fail_upload_session,
    cancel_upload_session,
    get_upload_session,
    get_upload_part_url,
)


logger = logging.getLogger(__name__)

router = APIRouter(prefix="/admin", tags=["admin"])
Admin = Depends(require_admin)


# ---------- shared course loader ----------

async def _course(
    db: AsyncSession,
    course_id: uuid.UUID,
) -> Course:
    result = await db.execute(
        select(Course)
        .where(
            Course.id == course_id,
            Course.deleted_at.is_(None),
        )
        .options(
            selectinload(Course.category),
            selectinload(Course.instructor),
            selectinload(Course.modules).selectinload(Module.lessons),
        )
    )

    course = result.unique().scalar_one_or_none()

    if not course:
        raise HTTPException(
            status_code=404,
            detail="Course not found",
        )

    return course


# ---------- dashboard stats ----------

@router.get("/stats")
async def stats(
    _: Profile = Admin,
    db: AsyncSession = Depends(get_db),
):
    revenue = await db.scalar(
        select(func.coalesce(func.sum(Payment.amount), 0)).where(
            Payment.status == PaymentStatus.paid
        )
    )

    students_count = await db.scalar(
        select(func.count()).select_from(Profile)
    )

    courses_count = await db.scalar(
        select(func.count())
        .select_from(Course)
        .where(Course.deleted_at.is_(None))
    )

    enrollments_count = await db.scalar(
        select(func.count()).select_from(Enrollment)
    )

    unread_messages = await db.scalar(
        select(func.count())
        .select_from(ContactSubmission)
        .where(ContactSubmission.is_read.is_(False))
    )

    return {
        "students": students_count or 0,
        "courses": courses_count or 0,
        "enrollments": enrollments_count or 0,
        "revenue": float(revenue or 0),
        "unread_messages": unread_messages or 0,
    }


# ---------- courses ----------

@router.get(
    "/courses",
    response_model=Page[CourseCard],
)
async def list_courses(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    _: Profile = Admin,
    db: AsyncSession = Depends(get_db),
):
    base = select(Course).where(
        Course.deleted_at.is_(None)
    )

    total = await db.scalar(
        select(func.count()).select_from(base.subquery())
    )

    result = await db.execute(
        base.options(
            selectinload(Course.category),
            selectinload(Course.instructor),
            selectinload(Course.modules),
        )
        .order_by(
            Course.sort_order,
            Course.created_at,
        )
        .offset((page - 1) * page_size)
        .limit(page_size)
    )

    courses = result.unique().scalars().all()

    return Page(
        items=[card(course) for course in courses],
        total=total or 0,
        page=page,
        page_size=page_size,
    )


@router.get(
    "/courses/{course_id}",
    response_model=AdminCourseDetail,
)
async def get_course(
    course_id: uuid.UUID,
    _: Profile = Admin,
    db: AsyncSession = Depends(get_db),
):
    course = await _course(db, course_id)

    output = AdminCourseDetail.model_validate(course)
    output.module_count = len(course.modules)

    for module_output, module in zip(
        output.modules,
        course.modules,
    ):
        for lesson_output, lesson in zip(
            module_output.lessons,
            module.lessons,
        ):
            lesson_output.description = lesson.description
            lesson_output.video_id = lesson.video_id
            lesson_output.has_video = bool(lesson.video_id)

    return output


@router.post(
    "/courses",
    response_model=CourseCard,
    status_code=201,
)
async def create_course(
    body: CourseIn,
    user: Profile = Admin,
    db: AsyncSession = Depends(get_db),
):
    course = Course(
        **body.model_dump(),
        status=CourseStatus.draft,
    )

    db.add(course)

    try:
        await db.flush()
    except IntegrityError:
        raise HTTPException(
            status_code=409,
            detail="A course with this slug already exists",
        )

    await audit(
        db,
        user.id,
        "create",
        "course",
        str(course.id),
        slug=course.slug,
    )

    # Reload relationships before building the response.
    result = await db.execute(
        select(Course)
        .where(Course.id == course.id)
        .options(
            selectinload(Course.category),
            selectinload(Course.instructor),
            selectinload(Course.modules),
        )
    )

    course = result.unique().scalar_one()

    return card(course)


@router.patch(
    "/courses/{course_id}",
    response_model=CourseCard,
)
async def update_course(
    course_id: uuid.UUID,
    body: CourseUpdate,
    user: Profile = Admin,
    db: AsyncSession = Depends(get_db),
):
    course = await _course(db, course_id)

    updates = body.model_dump(exclude_unset=True)

    for key, value in updates.items():
        setattr(course, key, value)

    try:
        await db.flush()
    except IntegrityError:
        raise HTTPException(
            status_code=409,
            detail="A course with this slug already exists",
        )

    await audit(
        db,
        user.id,
        "update",
        "course",
        str(course.id),
    )

    return card(course)


@router.post(
    "/courses/{course_id}/publish",
    response_model=CourseCard,
)
async def publish(
    course_id: uuid.UUID,
    user: Profile = Admin,
    db: AsyncSession = Depends(get_db),
):
    course = await _course(db, course_id)

    course.status = CourseStatus.published

    await audit(
        db,
        user.id,
        "publish",
        "course",
        str(course.id),
    )

    return card(course)


@router.post(
    "/courses/{course_id}/unpublish",
    response_model=CourseCard,
)
async def unpublish(
    course_id: uuid.UUID,
    user: Profile = Admin,
    db: AsyncSession = Depends(get_db),
):
    course = await _course(db, course_id)

    course.status = CourseStatus.draft

    await audit(
        db,
        user.id,
        "unpublish",
        "course",
        str(course.id),
    )

    return card(course)


@router.delete(
    "/courses/{course_id}",
    status_code=204,
)
async def delete_course(
    course_id: uuid.UUID,
    user: Profile = Admin,
    db: AsyncSession = Depends(get_db),
):
    course = await _course(db, course_id)

    course.deleted_at = utcnow()
    course.status = CourseStatus.draft

    await audit(
        db,
        user.id,
        "delete",
        "course",
        str(course.id),
    )


@router.put(
    "/courses/reorder",
    status_code=204,
)
async def reorder_courses(
    body: ReorderIn,
    user: Profile = Admin,
    db: AsyncSession = Depends(get_db),
):
    for index, course_id in enumerate(body.ids):
        course = await db.get(Course, course_id)

        if course and course.deleted_at is None:
            course.sort_order = index

    await audit(
        db,
        user.id,
        "reorder",
        "course",
    )


# ---------- curriculum: modules ----------

@router.post(
    "/courses/{course_id}/modules",
    status_code=201,
)
async def add_module(
    course_id: uuid.UUID,
    body: ModuleIn,
    user: Profile = Admin,
    db: AsyncSession = Depends(get_db),
):
    course = await _course(db, course_id)

    module = Module(
        course_id=course.id,
        title=body.title,
        is_locked=body.is_locked,
        sort_order=len(course.modules),
    )

    db.add(module)
    await db.flush()

    await audit(
        db,
        user.id,
        "create",
        "module",
        str(module.id),
        course_id=str(course.id),
        is_locked=module.is_locked,
    )

    return {
        "id": module.id,
        "title": module.title,
        "sort_order": module.sort_order,
        "is_locked": module.is_locked,
    }


@router.patch("/modules/{module_id}")
async def edit_module(
    module_id: uuid.UUID,
    body: ModuleUpdate,
    _: Profile = Admin,
    db: AsyncSession = Depends(get_db),
):
    m = await db.get(Module, module_id)

    if not m:
        raise HTTPException(404, "Module not found")

    updates = body.model_dump(exclude_unset=True)

    for field, value in updates.items():
        setattr(m, field, value)

    await db.flush()

    return {
        "id": m.id,
        "title": m.title,
        "is_locked": m.is_locked,
    }

@router.delete(
    "/modules/{module_id}",
    status_code=204,
)
async def delete_module(
    module_id: uuid.UUID,
    user: Profile = Admin,
    db: AsyncSession = Depends(get_db),
):
    module = await db.get(Module, module_id)

    if not module:
        raise HTTPException(
            status_code=404,
            detail="Module not found",
        )

    await audit(
        db,
        user.id,
        "delete",
        "module",
        str(module_id),
    )

    await db.delete(module)


@router.put(
    "/courses/{course_id}/modules/reorder",
    status_code=204,
)
async def reorder_modules(
    course_id: uuid.UUID,
    body: ReorderIn,
    _: Profile = Admin,
    db: AsyncSession = Depends(get_db),
):
    for index, module_id in enumerate(body.ids):
        module = await db.get(Module, module_id)

        if module and module.course_id == course_id:
            module.sort_order = index


# ---------- curriculum: lessons ----------

@router.post(
    "/modules/{module_id}/lessons",
    status_code=201,
)
async def add_lesson(
    module_id: uuid.UUID,
    body: LessonIn,
    user: Profile = Admin,
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Module)
        .where(Module.id == module_id)
        .options(selectinload(Module.lessons))
    )

    module = result.unique().scalar_one_or_none()

    if not module:
        raise HTTPException(
            status_code=404,
            detail="Module not found",
        )

    lesson = Lesson(
        module_id=module.id,
        sort_order=len(module.lessons),
        **body.model_dump(),
    )

    db.add(lesson)
    await db.flush()

    await audit(
        db,
        user.id,
        "create",
        "lesson",
        str(lesson.id),
        module_id=str(module.id),
    )

    return {
        "id": lesson.id,
        "title": lesson.title,
        "sort_order": lesson.sort_order,
    }


@router.patch("/lessons/{lesson_id}")
async def edit_lesson(
    lesson_id: uuid.UUID,
    body: LessonIn,
    user: Profile = Admin,
    db: AsyncSession = Depends(get_db),
):
    lesson = await db.get(Lesson, lesson_id)

    if not lesson:
        raise HTTPException(
            status_code=404,
            detail="Lesson not found",
        )

    for key, value in body.model_dump().items():
        setattr(lesson, key, value)

    await db.flush()

    await audit(
        db,
        user.id,
        "update",
        "lesson",
        str(lesson.id),
    )

    return {
        "id": lesson.id,
        "title": lesson.title,
    }


@router.delete(
    "/lessons/{lesson_id}",
    status_code=204,
)
async def delete_lesson(
    lesson_id: uuid.UUID,
    user: Profile = Admin,
    db: AsyncSession = Depends(get_db),
):
    lesson = await db.get(Lesson, lesson_id)

    if not lesson:
        raise HTTPException(
            status_code=404,
            detail="Lesson not found",
        )

    await audit(
        db,
        user.id,
        "delete",
        "lesson",
        str(lesson_id),
    )

    await db.delete(lesson)


@router.put(
    "/modules/{module_id}/lessons/reorder",
    status_code=204,
)
async def reorder_lessons(
    module_id: uuid.UUID,
    body: ReorderIn,
    _: Profile = Admin,
    db: AsyncSession = Depends(get_db),
):
    for index, lesson_id in enumerate(body.ids):
        lesson = await db.get(Lesson, lesson_id)

        if lesson and lesson.module_id == module_id:
            lesson.sort_order = index




# ---------- course and lesson media uploads ----------

COURSE_THUMBNAIL_BUCKET = "course-thumbnails"
LESSON_RESOURCE_BUCKET = "lesson-resources"

MAX_THUMBNAIL_BYTES = 10 * 1024 * 1024
MAX_RESOURCE_BYTES = 50 * 1024 * 1024

ALLOWED_THUMBNAIL_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}

ALLOWED_RESOURCE_TYPES = {
    "application/pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/msword",
    "application/vnd.ms-powerpoint",
    "application/vnd.ms-excel",
    "text/plain",
    "application/zip",
}


async def _read_upload_limited(
    file: UploadFile,
    max_bytes: int,
) -> bytes:
    """Read an upload while enforcing a hard byte limit."""
    chunks: list[bytes] = []
    total = 0

    try:
        while True:
            chunk = await file.read(1024 * 1024)
            if not chunk:
                break

            total += len(chunk)
            if total > max_bytes:
                raise HTTPException(
                    status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                    detail=f"File is too large. Maximum size is {max_bytes // (1024 * 1024)} MB.",
                )

            chunks.append(chunk)
    finally:
        await file.close()

    if total == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The uploaded file is empty.",
        )

    return b"".join(chunks)


def _safe_filename(filename: str | None) -> str:
    name = Path(filename or "upload").name.strip()
    # Avoid path traversal and control characters in storage object names.
    name = "".join(ch for ch in name if ch.isalnum() or ch in "._- ")
    name = name.strip(" .")
    return name[:180] or "upload"


def _supabase_public_url(bucket: str, object_key: str) -> str:
    settings = get_settings()
    base_url = settings.supabase_url.rstrip("/")
    encoded_key = quote(object_key, safe="/")
    return f"{base_url}/storage/v1/object/public/{bucket}/{encoded_key}"


@router.post("/courses/{course_id}/thumbnail")
async def upload_course_thumbnail(
    course_id: uuid.UUID,
    file: UploadFile = File(...),
    user: Profile = Admin,
    db: AsyncSession = Depends(get_db),
):
    course = await _course(db, course_id)

    content_type = (file.content_type or "").lower().split(";")[0].strip()
    extension = ALLOWED_THUMBNAIL_TYPES.get(content_type)
    if not extension:
        await file.close()
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Upload a JPG, PNG, or WEBP image.",
        )

    content = await _read_upload_limited(file, MAX_THUMBNAIL_BYTES)
    object_key = f"courses/{course.id}/{uuid.uuid4().hex}{extension}"

    await upload_file(
        bucket=COURSE_THUMBNAIL_BUCKET,
        object_key=object_key,
        file_content=content,
        content_type=content_type,
    )

    course.thumbnail_url = _supabase_public_url(
        COURSE_THUMBNAIL_BUCKET,
        object_key,
    )
    await db.flush()

    await audit(
        db,
        user.id,
        "upload_thumbnail",
        "course",
        str(course.id),
        object_key=object_key,
    )

    return {
        "thumbnail_url": course.thumbnail_url,
        "object_key": object_key,
    }


@router.post("/lessons/{lesson_id}/video")
async def upload_lesson_video(
    lesson_id: uuid.UUID,
    file: UploadFile = File(...),
    user: Profile = Admin,
    db: AsyncSession = Depends(get_db),
):
    lesson = await db.get(Lesson, lesson_id)
    if not lesson:
        await file.close()
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lesson not found.",
        )

    content_type = (file.content_type or "").lower().split(";")[0].strip()
    if not (content_type.startswith("video/") or content_type == "application/octet-stream"):
        await file.close()
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Upload a supported video file.",
        )

    filename = _safe_filename(file.filename)
    title = f"{lesson.title} - {filename}"

    # Bunny receives the file as a stream; it is not buffered in application memory.
    video_id = await create_and_upload_bunny_video(
        title=title[:200],
        file=file,
    )

    lesson.video_id = video_id
    await db.flush()

    await audit(
        db,
        user.id,
        "upload_video",
        "lesson",
        str(lesson.id),
        video_id=video_id,
    )

    return {
        "video_id": video_id,
        "has_video": True,
    }


@router.post("/lessons/{lesson_id}/resources", status_code=201)
async def upload_lesson_resource(
    lesson_id: uuid.UUID,
    file: UploadFile = File(...),
    title: str | None = Form(default=None),
    user: Profile = Admin,
    db: AsyncSession = Depends(get_db),
):
    lesson = await db.get(Lesson, lesson_id)
    if not lesson:
        await file.close()
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lesson not found.",
        )

    content_type = (file.content_type or "").lower().split(";")[0].strip()
    if content_type not in ALLOWED_RESOURCE_TYPES:
        await file.close()
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="This file type is not supported. Upload PDF, Office documents, ZIP, or TXT files.",
        )

    content = await _read_upload_limited(file, MAX_RESOURCE_BYTES)
    filename = _safe_filename(file.filename)
    extension = Path(filename).suffix.lower()
    object_key = (
        f"lessons/{lesson.id}/resources/"
        f"{uuid.uuid4().hex}{extension}"
    )

    await upload_file(
        bucket=LESSON_RESOURCE_BUCKET,
        object_key=object_key,
        file_content=content,
        content_type=content_type or "application/octet-stream",
    )

    asset = StorageAsset(
        object_key=object_key,
        filename=filename,
        content_type=content_type or "application/octet-stream",
        size_bytes=len(content),
        kind="document",
        status="ready",
        uploaded_by=user.id,
    )
    db.add(asset)
    await db.flush()

    resource = LessonResource(
        lesson_id=lesson.id,
        asset_id=asset.id,
        title=(title or "").strip()[:250] or filename,
    )
    db.add(resource)
    await db.flush()

    await audit(
        db,
        user.id,
        "upload_resource",
        "lesson_resource",
        str(resource.id),
        lesson_id=str(lesson.id),
        asset_id=str(asset.id),
    )

    return {
        "id": str(resource.id),
        "lesson_id": str(lesson.id),
        "title": resource.title,
        "filename": asset.filename,
        "content_type": asset.content_type,
        "size_bytes": asset.size_bytes,
    }


@router.get("/lessons/{lesson_id}/resources")
async def list_lesson_resources(
    lesson_id: uuid.UUID,
    _: Profile = Admin,
    db: AsyncSession = Depends(get_db),
):
    lesson = await db.get(Lesson, lesson_id)
    if not lesson:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lesson not found.",
        )

    result = await db.execute(
        select(LessonResource, StorageAsset)
        .join(StorageAsset, StorageAsset.id == LessonResource.asset_id)
        .where(
            LessonResource.lesson_id == lesson_id,
            StorageAsset.deleted_at.is_(None),
        )
        .order_by(LessonResource.created_at.asc())
    )

    return [
        {
            "id": str(resource.id),
            "lesson_id": str(resource.lesson_id),
            "title": resource.title,
            "filename": asset.filename,
            "content_type": asset.content_type,
            "size_bytes": asset.size_bytes,
        }
        for resource, asset in result.all()
    ]


@router.delete("/lesson-resources/{resource_id}", status_code=204)
async def delete_lesson_resource(
    resource_id: uuid.UUID,
    user: Profile = Admin,
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(LessonResource, StorageAsset)
        .join(StorageAsset, StorageAsset.id == LessonResource.asset_id)
        .where(LessonResource.id == resource_id)
    )
    row = result.first()

    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lesson resource not found.",
        )

    resource, asset = row

    # Delete the remote object before removing its database metadata.
    await delete_file(
        bucket=LESSON_RESOURCE_BUCKET,
        object_key=asset.object_key,
    )

    await audit(
        db,
        user.id,
        "delete_resource",
        "lesson_resource",
        str(resource.id),
        asset_id=str(asset.id),
    )

    await db.delete(resource)
    await db.delete(asset)
    await db.flush()



# ---------- direct resumable upload sessions ----------

async def _verify_upload_before_completion(
    upload_session: UploadSession,
) -> None:
    """
    Verify the uploaded object with its storage provider.
    Never trust a browser-only completion claim.
    """

    settings = get_settings()

    if upload_session.provider == "bunny":
        library_id = settings.bunny_stream_library_id.strip()
        api_key = settings.bunny_stream_api_key.strip()

        if not library_id or not api_key or not upload_session.provider_upload_id:
            raise HTTPException(
                status_code=503,
                detail="Bunny Stream verification is not configured.",
            )

        url = (
            f"https://video.bunnycdn.com/library/{library_id}/videos/"
            f"{upload_session.provider_upload_id}"
        )

        try:
            async with httpx.AsyncClient(timeout=30) as client:
                response = await client.get(
                    url,
                    headers={"AccessKey": api_key, "Accept": "application/json"},
                )
                if response.status_code == 404:
                    raise HTTPException(
                        status_code=409,
                        detail="Bunny has not received this video yet.",
                    )
                response.raise_for_status()
                video = response.json()

        except HTTPException:
            raise
        except httpx.HTTPStatusError as exc:
            raise HTTPException(
                status_code=502,
                detail="Could not verify the video with Bunny Stream.",
            ) from exc
        except (httpx.RequestError, ValueError) as exc:
            raise HTTPException(
                status_code=502,
                detail="Could not communicate with Bunny Stream.",
            ) from exc

        if video.get("guid") != upload_session.provider_upload_id:
            raise HTTPException(
                status_code=409,
                detail="Bunny video verification failed.",
            )

        # Diagnostic metadata only. Never log API keys, signatures, or tokens.
        logger.info(
            "[UPLOAD DEBUG] Bunny verification: session_id=%s video_id=%s "
            "storage_size=%s status=%s encode_progress=%s has_original=%s",
            upload_session.id,
            upload_session.provider_upload_id,
            video.get("storageSize"),
            video.get("status"),
            video.get("encodeProgress"),
            video.get("hasOriginal"),
        )

        # Upload completion and video encoding are separate stages. Bunny can
        # report storageSize=0 while processing has not populated that field,
        # even when the original upload is already present. Use hasOriginal as
        # the provider-side confirmation instead of requiring storageSize > 0.
        has_original = bool(video.get("hasOriginal"))
        try:
            bunny_status = int(video.get("status"))
        except (TypeError, ValueError):
            bunny_status = None

        if bunny_status == 5:
            logger.warning(
                "[UPLOAD DEBUG] Bunny reports failed video processing: "
                "session_id=%s video_id=%s status=%s encode_progress=%s",
                upload_session.id,
                upload_session.provider_upload_id,
                video.get("status"),
                video.get("encodeProgress"),
            )
            raise HTTPException(
                status_code=409,
                detail="Bunny reports that video processing failed. Check the video in Bunny Stream before retrying.",
            )

        if not has_original:
            logger.warning(
                "[UPLOAD DEBUG] Bunny original is not available yet: "
                "session_id=%s video_id=%s expected_size=%s status=%s "
                "storage_size=%s",
                upload_session.id,
                upload_session.provider_upload_id,
                upload_session.expected_size_bytes,
                video.get("status"),
                video.get("storageSize"),
            )
            raise HTTPException(
                status_code=409,
                detail="Bunny has not stored the original video yet. Please retry shortly.",
            )

        logger.info(
            "[UPLOAD DEBUG] Bunny original confirmed; allowing upload-session "
            "completion while encoding continues: session_id=%s video_id=%s "
            "status=%s encode_progress=%s storage_size=%s",
            upload_session.id,
            upload_session.provider_upload_id,
            video.get("status"),
            video.get("encodeProgress"),
            video.get("storageSize"),
        )
        return

    if upload_session.provider == "supabase":
        supabase_url, service_key = _storage_config()

        bucket = "lesson-resources"
        object_key = upload_session.object_key

        if not object_key:
            raise HTTPException(
                status_code=500,
                detail="Upload session is missing its storage object key.",
            )

        encoded_key = quote(object_key, safe="/")
        url = (
            f"{supabase_url}/storage/v1/object/authenticated/"
            f"{bucket}/{encoded_key}"
        )

        try:
            async with httpx.AsyncClient(timeout=30) as client:
                response = await client.get(
                    url,
                    headers={
                        "Authorization": f"Bearer {service_key}",
                        "apikey": service_key,
                        "Range": "bytes=0-0",
                    },
                )

                if response.status_code == 404:
                    raise HTTPException(
                        status_code=409,
                        detail="Supabase has not received this document yet.",
                    )

                if response.status_code not in (200, 206):
                    response.raise_for_status()

                content_range = response.headers.get("content-range", "")
                content_length = response.headers.get("content-length")

        except HTTPException:
            raise
        except httpx.HTTPStatusError as exc:
            raise HTTPException(
                status_code=502,
                detail="Could not verify the document with Supabase Storage.",
            ) from exc
        except httpx.RequestError as exc:
            raise HTTPException(
                status_code=502,
                detail="Could not communicate with Supabase Storage.",
            ) from exc

        # A one-byte range request should return the total object size
        # in Content-Range: bytes 0-0/<total>.
        match = re.fullmatch(r"bytes\s+\d+-\d+/(\d+)", content_range.strip())

        if match:
            actual_size = int(match.group(1))
        elif response.status_code == 200 and content_length:
            actual_size = int(content_length)
        else:
            raise HTTPException(
                status_code=502,
                detail="Supabase did not return verifiable document metadata.",
            )

        if actual_size != upload_session.expected_size_bytes:
            raise HTTPException(
                status_code=409,
                detail=(
                    "Uploaded document size does not match the expected size. "
                    f"Expected {upload_session.expected_size_bytes} bytes; "
                    f"received {actual_size} bytes."
                ),
            )

        return

    raise HTTPException(
        status_code=500,
        detail="Unsupported upload provider.",
    )


@router.post("/lessons/{lesson_id}/upload-sessions", status_code=201)
async def start_lesson_upload_session(
    lesson_id: uuid.UUID,
    payload: dict = Body(...),
    user: Profile = Admin,
    db: AsyncSession = Depends(get_db),
):
    result = await create_upload_session(
        db,
        lesson_id=lesson_id,
        uploaded_by=user.id,
        upload_type=payload.get("upload_type", ""),
        filename=payload.get("filename", ""),
        content_type=payload.get("content_type", ""),
        size_bytes=payload.get("size_bytes", 0),
        idempotency_key=payload.get("idempotency_key", ""),
    )

    await audit(
        db,
        user.id,
        "create_upload_session",
        "upload_session",
        result["session_id"],
        lesson_id=str(lesson_id),
        upload_type=result["upload_type"],
        provider=result["provider"],
    )

    return result


@router.post("/upload-sessions/{session_id}/started")
async def upload_session_started(
    session_id: uuid.UUID,
    user: Profile = Admin,
    db: AsyncSession = Depends(get_db),
):
    session = await mark_upload_started(
        db,
        session_id,
        user.id,
    )

    return {
        "session_id": str(session.id),
        "status": session.status,
    }


@router.post("/upload-sessions/{session_id}/parts/{part_number}/url")
async def upload_session_part_url(
    session_id: uuid.UUID,
    part_number: int,
    user: Profile = Admin,
    db: AsyncSession = Depends(get_db),
):
    """Return a short-lived Bunny Storage URL for one document part."""
    return await get_upload_part_url(
        db=db,
        session_id=session_id,
        uploaded_by=user.id,
        part_number=part_number,
    )


@router.post("/upload-sessions/{session_id}/complete")
async def finish_upload_session(
    session_id: uuid.UUID,
    payload: dict = Body(default={}),
    user: Profile = Admin,
    db: AsyncSession = Depends(get_db),
):
    logger.info(
        "[UPLOAD DEBUG] Completion requested: session_id=%s user_id=%s",
        session_id,
        user.id,
    )

    try:
        upload_session = await get_upload_session(
            db,
            session_id,
            user.id,
        )

        logger.info(
            "[UPLOAD DEBUG] Session loaded: id=%s status=%s provider=%s "
            "type=%s expected_size=%s provider_upload_id=%s object_key=%s",
            upload_session.id,
            upload_session.status,
            upload_session.provider,
            upload_session.upload_type,
            upload_session.expected_size_bytes,
            upload_session.provider_upload_id,
            upload_session.object_key,
        )

        if upload_session.status != "completed":
            # Bunny Storage multipart completion is handled by
            # complete_upload_session(), which completes the multipart upload
            # and verifies the stored object's size with HeadObject.
            # Keep the existing provider verification unchanged for Bunny
            # Stream videos and legacy Supabase upload sessions.
            if upload_session.provider in {"bunny", "supabase"}:
                logger.info(
                    "[UPLOAD DEBUG] Starting provider verification: session_id=%s",
                    session_id,
                )
                await _verify_upload_before_completion(upload_session)
                logger.info(
                    "[UPLOAD DEBUG] Provider verification successful: session_id=%s",
                    session_id,
                )
            elif upload_session.provider != "bunny_storage":
                raise HTTPException(
                    status_code=500,
                    detail="Unsupported upload provider.",
                )
        else:
            logger.info(
                "[UPLOAD DEBUG] Session already completed: session_id=%s",
                session_id,
            )

        logger.info(
            "[UPLOAD DEBUG] Calling complete_upload_session: session_id=%s",
            session_id,
        )
        result = await complete_upload_session(
            db,
            session_id,
            user.id,
            resource_title=payload.get("title"),
            parts=(
                payload.get("parts")
                if upload_session.provider == "bunny_storage"
                else None
            ),
        )
        logger.info(
            "[UPLOAD DEBUG] complete_upload_session returned successfully: session_id=%s",
            session_id,
        )

        await audit(
            db,
            user.id,
            "complete_upload_session",
            "upload_session",
            str(session_id),
            upload_type=upload_session.upload_type,
            provider=upload_session.provider,
        )

        logger.info(
            "[UPLOAD DEBUG] Completion endpoint successful: session_id=%s",
            session_id,
        )
        return result

    except HTTPException as exc:
        logger.warning(
            "[UPLOAD DEBUG] HTTP failure: session_id=%s status_code=%s detail=%s",
            session_id,
            exc.status_code,
            exc.detail,
        )
        raise
    except Exception:
        logger.exception(
            "[UPLOAD DEBUG] Unexpected completion error: session_id=%s",
            session_id,
        )
        raise


@router.post("/upload-sessions/{session_id}/failed")
async def upload_session_failed(
    session_id: uuid.UUID,
    payload: dict = Body(default={}),
    user: Profile = Admin,
    db: AsyncSession = Depends(get_db),
):
    session = await fail_upload_session(
        db,
        session_id,
        user.id,
        str(payload.get("error_message") or "Upload failed."),
    )

    await audit(
        db,
        user.id,
        "fail_upload_session",
        "upload_session",
        str(session.id),
        upload_type=session.upload_type,
    )

    return {
        "session_id": str(session.id),
        "status": session.status,
    }


@router.post("/upload-sessions/{session_id}/cancel")
async def upload_session_cancelled(
    session_id: uuid.UUID,
    user: Profile = Admin,
    db: AsyncSession = Depends(get_db),
):
    session = await cancel_upload_session(
        db,
        session_id,
        user.id,
    )

    await audit(
        db,
        user.id,
        "cancel_upload_session",
        "upload_session",
        str(session.id),
    )

    return {
        "session_id": str(session.id),
        "status": session.status,
    }



# ---------- simple content resources ----------

def crud(
    prefix: str,
    Model,
    In,
    Out,
    order,
    entity: str,
):

    @router.get(
        f"/{prefix}",
        response_model=list[Out],
        name=f"list_{prefix}",
    )
    async def _list(
        _: Profile = Admin,
        db: AsyncSession = Depends(get_db),
    ):
        result = await db.scalars(
            select(Model).order_by(*order)
        )

        return result.all()

    @router.post(
        f"/{prefix}",
        response_model=Out,
        status_code=201,
        name=f"create_{prefix}",
    )
    async def _create(
        body: In,
        user: Profile = Admin,
        db: AsyncSession = Depends(get_db),
    ):
        row = Model(**body.model_dump())

        db.add(row)

        try:
            await db.flush()
        except IntegrityError:
            raise HTTPException(
                status_code=409,
                detail="Already exists",
            )

        await audit(
            db,
            user.id,
            "create",
            entity,
        )

        return row

    @router.put(
        f"/{prefix}/{{item_id}}",
        response_model=Out,
        name=f"update_{prefix}",
    )
    async def _update(
        item_id: uuid.UUID,
        body: In,
        user: Profile = Admin,
        db: AsyncSession = Depends(get_db),
    ):
        row = await db.get(Model, item_id)

        if not row:
            raise HTTPException(
                status_code=404,
                detail="Not found",
            )

        for key, value in body.model_dump().items():
            setattr(row, key, value)

        await audit(
            db,
            user.id,
            "update",
            entity,
            str(item_id),
        )

        return row

    @router.delete(
        f"/{prefix}/{{item_id}}",
        status_code=204,
        name=f"delete_{prefix}",
    )
    async def _delete(
        item_id: uuid.UUID,
        user: Profile = Admin,
        db: AsyncSession = Depends(get_db),
    ):
        row = await db.get(Model, item_id)

        if not row:
            raise HTTPException(
                status_code=404,
                detail="Not found",
            )

        await db.delete(row)

        await audit(
            db,
            user.id,
            "delete",
            entity,
            str(item_id),
        )


crud(
    "categories",
    Category,
    CategoryIn,
    CategoryOut,
    (Category.sort_order,),
    "category",
)

crud(
    "testimonials",
    Testimonial,
    TestimonialIn,
    TestimonialOut,
    (Testimonial.sort_order,),
    "testimonial",
)

crud(
    "faqs",
    FAQ,
    FAQIn,
    FAQOut,
    (FAQ.sort_order,),
    "faq",
)


# ---------- homepage content ----------

@router.put(
    "/content/{key}",
    response_model=SectionOut,
)
async def upsert_section(
    key: str,
    body: SectionIn,
    user: Profile = Admin,
    db: AsyncSession = Depends(get_db),
):
    if (
        not key.replace("-", "").replace("_", "").isalnum()
        or len(key) > 80
    ):
        raise HTTPException(
            status_code=422,
            detail="Invalid key",
        )

    section = await db.get(HomepageSection, key)

    if not section:
        section = HomepageSection(key=key)
        db.add(section)

    section.content = body.content
    section.is_visible = body.is_visible
    section.sort_order = body.sort_order

    await audit(
        db,
        user.id,
        "upsert",
        "content",
        key,
    )

    return section


# ---------- students ----------

# ---------- students ----------

@router.get("/students")
async def students(
    q: str | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    _: Profile = Admin,
    db: AsyncSession = Depends(get_db),
):
    # Return only student accounts, excluding admin accounts.
    base = (
        select(Profile)
        .where(
            Profile.deleted_at.is_(None),
            Profile.roles.any(UserRole.role == Role.student),
        )
    )

    if q:
        search = q.strip()

        base = base.where(
            Profile.email.ilike(f"%{search}%")
            | Profile.full_name.ilike(f"%{search}%")
        )

    total = await db.scalar(
        select(func.count()).select_from(base.subquery())
    )

    result = await db.execute(
        base.options(selectinload(Profile.roles))
        .order_by(Profile.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    )

    profiles = result.unique().scalars().all()

    return {
        "items": [
            {
                "id": str(profile.id),
                "email": profile.email,
                "full_name": profile.full_name,
                "is_active": profile.is_active,
                "roles": [
                    role.role.value for role in profile.roles
                ],
                "created_at": profile.created_at,
            }
            for profile in profiles
        ],
        "total": total or 0,
        "page": page,
        "page_size": page_size,
    }

@router.post(
    "/students/{user_id}/suspend",
    status_code=204,
)
async def suspend(
    user_id: uuid.UUID,
    user: Profile = Admin,
    db: AsyncSession = Depends(get_db),
):
    profile = await db.get(Profile, user_id)

    if not profile:
        raise HTTPException(
            status_code=404,
            detail="User not found",
        )

    admin_email = (
        get_settings().admin_email.strip().lower()
    )

    if (
        admin_email
        and profile.email.strip().lower() == admin_email
    ):
        raise HTTPException(
            status_code=403,
            detail="The configured admin account cannot be suspended here",
        )

    profile.is_active = False

    await audit(
        db,
        user.id,
        "suspend",
        "user",
        str(user_id),
    )


@router.post(
    "/students/{user_id}/reactivate",
    status_code=204,
)
async def reactivate(
    user_id: uuid.UUID,
    user: Profile = Admin,
    db: AsyncSession = Depends(get_db),
):
    profile = await db.get(Profile, user_id)

    if not profile:
        raise HTTPException(
            status_code=404,
            detail="User not found",
        )

    profile.is_active = True

    await audit(
        db,
        user.id,
        "reactivate",
        "user",
        str(user_id),
    )


# ---------- contact submissions ----------

@router.get("/contact-submissions")
async def inbox(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    _: Profile = Admin,
    db: AsyncSession = Depends(get_db),
):
    total = await db.scalar(
        select(func.count()).select_from(ContactSubmission)
    )

    result = await db.scalars(
        select(ContactSubmission)
        .order_by(ContactSubmission.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    )

    submissions = result.all()

    return {
        "items": [
            {
                "id": submission.id,
                "name": submission.name,
                "email": submission.email,
                "subject": submission.subject,
                "message": submission.message,
                "is_read": submission.is_read,
                "created_at": submission.created_at,
            }
            for submission in submissions
        ],
        "total": total or 0,
        "page": page,
        "page_size": page_size,
    }


@router.post(
    "/contact-submissions/{sid}/read",
    status_code=204,
)
async def mark_read(
    sid: uuid.UUID,
    user: Profile = Admin,
    db: AsyncSession = Depends(get_db),
):
    submission = await db.get(ContactSubmission, sid)

    if not submission:
        raise HTTPException(
            status_code=404,
            detail="Contact submission not found",
        )

    submission.is_read = True

    await audit(
        db,
        user.id,
        "mark_read",
        "contact_submission",
        str(sid),
    )
