import logging
import uuid
from datetime import timedelta
from pathlib import PurePath
from typing import Any

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import utcnow
from app.models import Lesson, StorageAsset, UploadSession, LessonResource
from app.services.bunny import (
    create_bunny_video,
    generate_bunny_tus_credentials,
)
from app.services.storage import (
    abort_multipart_upload,
    complete_multipart_upload,
    create_multipart_upload,
    create_presigned_upload_part_url,
    verify_uploaded_file,
)

logger = logging.getLogger(__name__)

MAX_VIDEO_BYTES = 10 * 1024 * 1024 * 1024  # 10 GB application limit
MAX_DOCUMENT_BYTES = 2 * 1024 * 1024 * 1024  # 2 GB application limit

# S3 multipart uploads require each non-final part to be at least 5 MiB.
DOCUMENT_PART_SIZE_BYTES = 16 * 1024 * 1024
DOCUMENT_PART_URL_EXPIRY_SECONDS = 900

ALLOWED_DOCUMENT_TYPES = {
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

SESSION_EXPIRY_HOURS = 24


def _validate_upload(
    upload_type: str,
    filename: str,
    content_type: str,
    size_bytes: int,
) -> None:
    if upload_type not in {"video", "document"}:
        raise HTTPException(status_code=400, detail="Unsupported upload type.")

    if not filename or len(filename) > 300:
        raise HTTPException(status_code=400, detail="Invalid filename.")

    if not content_type or len(content_type) > 120:
        raise HTTPException(status_code=400, detail="Invalid content type.")

    if not isinstance(size_bytes, int) or size_bytes <= 0:
        raise HTTPException(status_code=400, detail="The uploaded file is empty.")

    if upload_type == "video":
        if not content_type.startswith("video/"):
            raise HTTPException(status_code=400, detail="Please select a valid video file.")
        if size_bytes > MAX_VIDEO_BYTES:
            raise HTTPException(
                status_code=413,
                detail="Video exceeds the configured 10 GB upload limit.",
            )

    if upload_type == "document":
        if content_type not in ALLOWED_DOCUMENT_TYPES:
            raise HTTPException(
                status_code=400,
                detail="This document format is not supported.",
            )
        if size_bytes > MAX_DOCUMENT_BYTES:
            raise HTTPException(
                status_code=413,
                detail="Document exceeds the configured 2 GB upload limit.",
            )


async def _get_lesson(db: AsyncSession, lesson_id: uuid.UUID) -> Lesson:
    result = await db.execute(select(Lesson).where(Lesson.id == lesson_id))
    lesson = result.scalar_one_or_none()
    if not lesson:
        raise HTTPException(status_code=404, detail="Lesson not found.")
    return lesson


def _safe_filename(filename: str) -> str:
    name = PurePath(filename).name.strip()
    name = "".join(ch for ch in name if ch.isalnum() or ch in "._- ")
    name = name.strip(" .")
    return name[:180] or "upload"


async def create_upload_session(
    db: AsyncSession,
    *,
    lesson_id: uuid.UUID,
    uploaded_by: uuid.UUID,
    upload_type: str,
    filename: str,
    content_type: str,
    size_bytes: int,
    idempotency_key: str,
    resource_title: str | None = None,
) -> dict:
    """
    Create a provider upload session.

    Videos continue using Bunny Stream TUS.
    Documents use Bunny Storage S3 multipart uploads.
    """
    _validate_upload(upload_type, filename, content_type, size_bytes)

    if not idempotency_key or len(idempotency_key) > 100:
        raise HTTPException(status_code=400, detail="A valid idempotency key is required.")

    await _get_lesson(db, lesson_id)

    existing_result = await db.execute(
        select(UploadSession).where(UploadSession.idempotency_key == idempotency_key)
    )
    existing = existing_result.scalar_one_or_none()

    if existing:
        if (
            existing.lesson_id != lesson_id
            or existing.uploaded_by != uploaded_by
            or existing.expected_size_bytes != size_bytes
            or existing.filename != filename
            or existing.upload_type != upload_type
        ):
            raise HTTPException(
                status_code=409,
                detail="Idempotency key was already used for another upload.",
            )

        if existing.status in {"completed", "cancelled", "expired", "failed"}:
            raise HTTPException(
                status_code=409,
                detail="This upload session is no longer active.",
            )

        return await _get_upload_credentials(existing)

    session_id = uuid.uuid4()
    safe_filename = _safe_filename(filename)

    provider_upload_id: str | None = None
    object_key: str | None = None

    if upload_type == "video":
        provider = "bunny"
        provider_upload_id = await create_bunny_video(
            title=PurePath(safe_filename).stem[:200] or "Course video"
        )
    else:
        provider = "bunny_storage"
        object_key = (
            f"lessons/{lesson_id}/resources/{session_id}/{safe_filename}"
        )

        # Create the remote multipart session before saving its ID.
        multipart = await create_multipart_upload(
            object_key=object_key,
            content_type=content_type,
        )
        provider_upload_id = multipart["upload_id"]

    upload_session = UploadSession(
        id=session_id,
        lesson_id=lesson_id,
        uploaded_by=uploaded_by,
        provider=provider,
        upload_type=upload_type,
        provider_upload_id=provider_upload_id,
        object_key=object_key,
        filename=safe_filename,
        content_type=content_type,
        expected_size_bytes=size_bytes,
        status="pending",
        idempotency_key=idempotency_key,
        expires_at=utcnow() + timedelta(hours=SESSION_EXPIRY_HOURS),
    )

    db.add(upload_session)

    try:
        await db.flush()
        await db.commit()
        await db.refresh(upload_session)
    except Exception as exc:
        await db.rollback()
        if provider == "bunny_storage" and object_key and provider_upload_id:
            try:
                await abort_multipart_upload(object_key, provider_upload_id)
            except Exception:
                logger.exception(
                    "Could not abort orphaned Bunny multipart upload after DB failure."
                )
        logger.exception("Could not save upload session.")
        raise HTTPException(
            status_code=500,
            detail="Could not create upload session.",
        ) from exc

    return await _get_upload_credentials(upload_session)


async def _get_upload_credentials(upload_session: UploadSession) -> dict:
    if upload_session.status not in {"pending", "uploading"}:
        raise HTTPException(status_code=409, detail="Upload session is not active.")

    if upload_session.expires_at and upload_session.expires_at <= utcnow():
        upload_session.status = "expired"
        raise HTTPException(status_code=410, detail="Upload session has expired.")

    if upload_session.provider == "bunny":
        credentials = generate_bunny_tus_credentials(
            video_id=upload_session.provider_upload_id,
        )
    elif upload_session.provider == "bunny_storage":
        credentials = {
            "upload_id": upload_session.provider_upload_id,
            "object_key": upload_session.object_key,
            "part_size_bytes": DOCUMENT_PART_SIZE_BYTES,
            "part_url_expiry_seconds": DOCUMENT_PART_URL_EXPIRY_SECONDS,
            "max_parts": 10_000,
        }
    else:
        raise HTTPException(status_code=500, detail="Unknown upload provider.")

    return {
        "session_id": str(upload_session.id),
        "provider": upload_session.provider,
        "upload_type": upload_session.upload_type,
        "filename": upload_session.filename,
        "content_type": upload_session.content_type,
        "expected_size_bytes": upload_session.expected_size_bytes,
        "status": upload_session.status,
        "expires_at": upload_session.expires_at.isoformat()
        if upload_session.expires_at
        else None,
        "upload": credentials,
    }


async def get_upload_part_url(
    db: AsyncSession,
    session_id: uuid.UUID,
    uploaded_by: uuid.UUID,
    part_number: int,
) -> dict[str, Any]:
    """Return a short-lived presigned URL for one document part."""
    upload_session = await get_upload_session(db, session_id, uploaded_by)

    if upload_session.provider != "bunny_storage" or upload_session.upload_type != "document":
        raise HTTPException(status_code=409, detail="This session is not a Bunny Storage document upload.")

    if upload_session.status not in {"pending", "uploading"}:
        raise HTTPException(status_code=409, detail="Upload session is not active.")

    if upload_session.expires_at and upload_session.expires_at <= utcnow():
        upload_session.status = "expired"
        await db.commit()
        raise HTTPException(status_code=410, detail="Upload session has expired.")

    total_parts = (
        upload_session.expected_size_bytes + DOCUMENT_PART_SIZE_BYTES - 1
    ) // DOCUMENT_PART_SIZE_BYTES

    if not 1 <= part_number <= total_parts or part_number > 10_000:
        raise HTTPException(status_code=400, detail="Invalid multipart part number.")

    url = await create_presigned_upload_part_url(
        object_key=upload_session.object_key,
        upload_id=upload_session.provider_upload_id,
        part_number=part_number,
        expires_in=DOCUMENT_PART_URL_EXPIRY_SECONDS,
    )

    return {
        "session_id": str(upload_session.id),
        "part_number": part_number,
        "upload_url": url,
        "expires_in": DOCUMENT_PART_URL_EXPIRY_SECONDS,
    }


async def get_upload_session(
    db: AsyncSession,
    session_id: uuid.UUID,
    uploaded_by: uuid.UUID | None = None,
) -> UploadSession:
    query = select(UploadSession).where(UploadSession.id == session_id)
    if uploaded_by is not None:
        query = query.where(UploadSession.uploaded_by == uploaded_by)

    result = await db.execute(query)
    upload_session = result.scalar_one_or_none()

    if not upload_session:
        raise HTTPException(status_code=404, detail="Upload session not found.")
    return upload_session


async def mark_upload_started(
    db: AsyncSession,
    session_id: uuid.UUID,
    uploaded_by: uuid.UUID,
) -> UploadSession:
    upload_session = await get_upload_session(db, session_id, uploaded_by)

    if upload_session.status not in {"pending", "uploading"}:
        raise HTTPException(status_code=409, detail="Upload session cannot be started.")

    if upload_session.expires_at and upload_session.expires_at <= utcnow():
        upload_session.status = "expired"
        await db.commit()
        raise HTTPException(status_code=410, detail="Upload session has expired.")

    upload_session.status = "uploading"
    await db.commit()
    await db.refresh(upload_session)
    return upload_session


async def complete_upload_session(
    db: AsyncSession,
    session_id: uuid.UUID,
    uploaded_by: uuid.UUID,
    *,
    resource_title: str | None = None,
    parts: list[dict[str, Any]] | None = None,
) -> dict:
    """
    Finalize an upload.

    For documents, this function completes Bunny's multipart upload and verifies
    the resulting object size before creating StorageAsset/LessonResource rows.
    For videos, provider verification remains in the admin API as before.
    """
    upload_session = await get_upload_session(db, session_id, uploaded_by)

    if upload_session.status == "completed":
        return {
            "session_id": str(upload_session.id),
            "status": "completed",
            "message": "Upload already completed.",
        }

    if upload_session.status not in {"pending", "uploading"}:
        raise HTTPException(status_code=409, detail="Upload session cannot be completed.")

    if upload_session.expires_at and upload_session.expires_at <= utcnow():
        upload_session.status = "expired"
        await db.commit()
        raise HTTPException(status_code=410, detail="Upload session has expired.")

    lesson = await _get_lesson(db, upload_session.lesson_id)

    if upload_session.upload_type == "video":
        lesson.video_id = upload_session.provider_upload_id

    elif upload_session.upload_type == "document":
        if upload_session.provider != "bunny_storage":
            raise HTTPException(status_code=500, detail="Unsupported document storage provider.")

        if not parts:
            raise HTTPException(status_code=400, detail="Uploaded multipart parts are required.")

        # CompleteMultipartUpload requires the exact ETags returned by Bunny for
        # each successful UploadPart request.
        await complete_multipart_upload(
            object_key=upload_session.object_key,
            upload_id=upload_session.provider_upload_id,
            parts=parts,
        )

        metadata = await verify_uploaded_file(upload_session.object_key)
        actual_size = metadata["size_bytes"]

        if actual_size != upload_session.expected_size_bytes:
            # Keep the object out of the course database if size verification fails.
            try:
                from app.services.storage import delete_file
                await delete_file("lesson-resources", upload_session.object_key)
            except Exception:
                logger.exception("Could not delete a size-mismatched Bunny Storage object.")

            raise HTTPException(
                status_code=409,
                detail=(
                    "Uploaded document size does not match the expected size. "
                    f"Expected {upload_session.expected_size_bytes} bytes; "
                    f"received {actual_size} bytes."
                ),
            )

        asset = StorageAsset(
            object_key=upload_session.object_key,
            filename=upload_session.filename,
            content_type=upload_session.content_type,
            size_bytes=actual_size,
            kind="document",
            status="ready",
            uploaded_by=uploaded_by,
        )
        db.add(asset)
        await db.flush()

        resource = LessonResource(
            lesson_id=upload_session.lesson_id,
            asset_id=asset.id,
            title=(
                resource_title.strip()[:250]
                if resource_title and resource_title.strip()
                else upload_session.filename[:250]
            ),
        )
        db.add(resource)

    upload_session.status = "completed"
    upload_session.completed_at = utcnow()
    upload_session.error_message = None

    try:
        await db.commit()
    except Exception as exc:
        await db.rollback()
        logger.exception("Could not finalize upload session.")
        raise HTTPException(
            status_code=500,
            detail="Could not finalize uploaded file.",
        ) from exc

    return {
        "session_id": str(upload_session.id),
        "status": "completed",
        "upload_type": upload_session.upload_type,
        "video_id": upload_session.provider_upload_id
        if upload_session.upload_type == "video"
        else None,
        "object_key": upload_session.object_key
        if upload_session.upload_type == "document"
        else None,
    }


async def fail_upload_session(
    db: AsyncSession,
    session_id: uuid.UUID,
    uploaded_by: uuid.UUID,
    error_message: str,
) -> UploadSession:
    upload_session = await get_upload_session(db, session_id, uploaded_by)

    if upload_session.status == "completed":
        raise HTTPException(
            status_code=409,
            detail="Completed uploads cannot be marked as failed.",
        )

    upload_session.status = "failed"
    upload_session.error_message = (
        error_message[:2000] if error_message else "Upload failed."
    )
    await db.commit()
    await db.refresh(upload_session)
    return upload_session


async def cancel_upload_session(
    db: AsyncSession,
    session_id: uuid.UUID,
    uploaded_by: uuid.UUID,
) -> UploadSession:
    upload_session = await get_upload_session(db, session_id, uploaded_by)

    if upload_session.status == "completed":
        raise HTTPException(
            status_code=409,
            detail="Completed uploads cannot be cancelled.",
        )

    if upload_session.status == "cancelled":
        return upload_session

    if (
        upload_session.provider == "bunny_storage"
        and upload_session.object_key
        and upload_session.provider_upload_id
    ):
        await abort_multipart_upload(
            upload_session.object_key,
            upload_session.provider_upload_id,
        )

    upload_session.status = "cancelled"
    await db.commit()
    await db.refresh(upload_session)
    return upload_session
