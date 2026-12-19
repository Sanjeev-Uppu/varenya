
import uuid
from pathlib import Path
from urllib.parse import quote

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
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
from app.services.storage import upload_file, delete_file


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
