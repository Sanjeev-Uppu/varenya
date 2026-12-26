"""
Storage helpers for legacy Supabase files and new Bunny Storage uploads.

New lesson documents use Bunny Storage S3 multipart uploads:
- The backend creates/finishes/aborts multipart sessions.
- The browser uploads parts directly to short-lived presigned URLs.
- Bunny credentials remain backend-only.

Legacy Supabase helpers are retained so existing files and thumbnail workflows
continue to work during the migration.
"""

import asyncio
import base64
import json
import logging
import os
import time
from typing import Any
from urllib.parse import quote, urlparse

import boto3
import httpx
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError
from fastapi import HTTPException

from app.core.config import get_settings


logger = logging.getLogger(__name__)

DEFAULT_PART_URL_EXPIRY = 900
MIN_PART_SIZE_BYTES = 5 * 1024 * 1024
LESSON_RESOURCE_BUCKET = "lesson-resources"


# ---------------------------------------------------------------------------
# LEGACY SUPABASE CONFIGURATION
# ---------------------------------------------------------------------------

def _storage_config() -> tuple[str, str]:
    """Return the configured Supabase URL and service-role key."""
    settings = get_settings()

    supabase_url = (settings.supabase_url or "").rstrip("/")
    service_key = (settings.supabase_service_role_key or "").strip()

    if not supabase_url or not service_key:
        raise HTTPException(
            status_code=503,
            detail="Supabase Storage is not configured.",
        )

    return supabase_url, service_key


def _headers(service_key: str) -> dict[str, str]:
    return {
        "Authorization": f"Bearer {service_key}",
        "apikey": service_key,
    }


def _resumable_endpoint(supabase_url: str) -> str:
    """Return Supabase's direct Storage hostname for hosted projects."""
    parsed = urlparse(supabase_url)
    hostname = parsed.hostname or ""

    if hostname.endswith(".supabase.co"):
        project_ref = hostname.removesuffix(".supabase.co")
        if project_ref:
            return (
                f"https://{project_ref}.storage.supabase.co"
                "/storage/v1/upload/resumable"
            )

    return f"{supabase_url}/storage/v1/upload/resumable"


def _validate_legacy_object(bucket: str, object_key: str) -> None:
    if (
        not bucket
        or not object_key
        or object_key.startswith("/")
        or "\\" in object_key
        or any(part in ("", ".", "..") for part in object_key.split("/"))
    ):
        raise HTTPException(status_code=400, detail="Invalid storage object key.")


# ---------------------------------------------------------------------------
# LEGACY SUPABASE JWT DIAGNOSTICS
# ---------------------------------------------------------------------------

def _decode_jwt_segment(segment: str) -> dict:
    """Decode a JWT segment for diagnostics only; does not verify its signature."""
    padded = segment + "=" * (-len(segment) % 4)
    decoded = base64.urlsafe_b64decode(padded)
    result = json.loads(decoded)

    if not isinstance(result, dict):
        raise ValueError("JWT segment is not a JSON object.")

    return result


def _log_upload_token_claims(
    token: str,
    bucket: str,
    object_key: str,
) -> None:
    """Log non-secret JWT claims; never log the token or signature."""
    try:
        segments = token.split(".")
        if len(segments) != 3:
            logger.error(
                "[SUPABASE JWT DEBUG] Invalid compact token structure: segments=%s",
                len(segments),
            )
            return

        jwt_header = _decode_jwt_segment(segments[0])
        jwt_payload = _decode_jwt_segment(segments[1])
        issued_at = jwt_payload.get("iat")
        expires_at = jwt_payload.get("exp")
        seconds_until_expiry = None

        if isinstance(expires_at, (int, float)):
            seconds_until_expiry = int(expires_at - time.time())

        expected_url = f"{bucket}/{object_key}"
        logger.info(
            "[SUPABASE JWT DEBUG] algorithm=%s key_id=%s scope=%s "
            "token_url_matches=%s issued_at=%s expires_at=%s "
            "seconds_until_expiry=%s",
            jwt_header.get("alg"),
            jwt_header.get("kid"),
            jwt_payload.get("scope"),
            jwt_payload.get("url") == expected_url,
            issued_at,
            expires_at,
            seconds_until_expiry,
        )
    except Exception:
        logger.exception("[SUPABASE JWT DEBUG] Could not inspect token claims.")


# ---------------------------------------------------------------------------
# LEGACY SUPABASE RESUMABLE UPLOAD CREDENTIALS
# Retained for any in-progress/older Supabase upload workflow.
# ---------------------------------------------------------------------------

async def create_resumable_upload_credentials(
    bucket: str,
    object_key: str,
) -> dict:
    if not bucket or not object_key:
        raise HTTPException(
            status_code=400,
            detail="Bucket and object key are required.",
        )
    _validate_legacy_object(bucket, object_key)

    supabase_url, service_key = _storage_config()
    encoded_bucket = quote(bucket, safe="")
    encoded_key = quote(object_key, safe="/")
    signing_url = (
        f"{supabase_url}/storage/v1/object/upload/sign/"
        f"{encoded_bucket}/{encoded_key}"
    )

    try:
        async with httpx.AsyncClient(timeout=30) as client:
            response = await client.post(
                signing_url,
                headers={**_headers(service_key), "x-upsert": "false"},
            )
            response.raise_for_status()
            result = response.json()
    except httpx.HTTPStatusError as exc:
        logger.error(
            "[SUPABASE UPLOAD] Signed upload request failed: status=%s",
            exc.response.status_code,
        )
        raise HTTPException(
            status_code=502,
            detail="Could not create a resumable upload session.",
        ) from exc
    except httpx.RequestError as exc:
        logger.exception("[SUPABASE UPLOAD] Connection error creating signed token.")
        raise HTTPException(
            status_code=502,
            detail="Could not connect to Supabase Storage.",
        ) from exc
    except ValueError as exc:
        logger.error("[SUPABASE UPLOAD] Supabase returned invalid JSON.")
        raise HTTPException(
            status_code=502,
            detail="Supabase returned an invalid signing response.",
        ) from exc

    if not isinstance(result, dict):
        raise HTTPException(
            status_code=502,
            detail="Supabase returned an invalid signing response.",
        )

    token = result.get("token")
    logger.info(
        "[SUPABASE UPLOAD] Signed response: keys=%s token_type=%s "
        "token_length=%s url_present=%s",
        list(result.keys()),
        type(token).__name__,
        len(token) if isinstance(token, str) else None,
        bool(result.get("url")),
    )

    if not isinstance(token, str) or not token:
        raise HTTPException(
            status_code=502,
            detail="Supabase did not return a valid upload token.",
        )

    token_segments = token.split(".")
    if len(token_segments) != 3 or not all(token_segments):
        raise HTTPException(
            status_code=502,
            detail="Supabase returned an invalid upload token.",
        )

    _log_upload_token_claims(token, bucket, object_key)
    endpoint = _resumable_endpoint(supabase_url)

    return {
        "endpoint": endpoint,
        "token": token,
        "bucket": bucket,
        "object_key": object_key,
        "expires_in": 7200,
    }


# ---------------------------------------------------------------------------
# BUNNY STORAGE S3 CONFIGURATION
# ---------------------------------------------------------------------------

def _bunny_storage_config() -> tuple[str, str, str, str]:
    """Return Storage Zone, password, S3 endpoint and region."""
    settings = get_settings()

    zone = (
        os.getenv("BUNNY_STORAGE_ZONE")
        or getattr(settings, "bunny_storage_zone", None)
        or ""
    ).strip()
    secret = (
        os.getenv("BUNNY_STORAGE_SECRET_KEY")
        or os.getenv("BUNNY_STORAGE_PASSWORD")
        or getattr(settings, "bunny_storage_secret_key", None)
        or ""
    ).strip()
    endpoint = (
        os.getenv("BUNNY_STORAGE_ENDPOINT")
        or getattr(settings, "bunny_storage_endpoint", None)
        or "https://de-s3.storage.bunnycdn.com"
    ).strip().rstrip("/")
    region = (
        os.getenv("BUNNY_STORAGE_REGION")
        or getattr(settings, "bunny_storage_region", None)
        or "de"
    ).strip()

    if not zone or not secret or not endpoint or not region:
        raise HTTPException(
            status_code=503,
            detail="Bunny Storage is not configured on the server.",
        )

    return zone, secret, endpoint, region


def _s3_client():
    zone, secret, endpoint, region = _bunny_storage_config()
    client = boto3.client(
        "s3",
        endpoint_url=endpoint,
        region_name=region,
        aws_access_key_id=zone,
        aws_secret_access_key=secret,
        config=Config(
            signature_version="s3v4",
            s3={"addressing_style": "path"},
            request_checksum_calculation="when_required",
            response_checksum_validation="when_required",
            retries={"max_attempts": 4, "mode": "standard"},
            connect_timeout=10,
            read_timeout=60,
        ),
    )
    return client, zone


def _validate_object_key(object_key: str) -> None:
    if (
        not object_key
        or object_key.startswith("/")
        or "\\" in object_key
        or any(part in ("", ".", "..") for part in object_key.split("/"))
    ):
        raise HTTPException(status_code=400, detail="Invalid storage object key.")


def _raise_storage_error(action: str, exc: Exception) -> None:
    status_code = 502
    if isinstance(exc, ClientError):
        response = exc.response or {}
        code = str(response.get("Error", {}).get("Code", ""))
        logger.error("[BUNNY STORAGE] %s failed: code=%s", action, code)
        if code in {"NoSuchKey", "NotFound", "404"}:
            status_code = 404
    else:
        logger.exception("[BUNNY STORAGE] %s failed.", action)

    raise HTTPException(
        status_code=status_code,
        detail=f"Bunny Storage could not {action.lower()}.",
    ) from exc


# ---------------------------------------------------------------------------
# BUNNY MULTIPART UPLOADS (browser -> Bunny Storage)
# ---------------------------------------------------------------------------

async def create_multipart_upload(
    object_key: str,
    content_type: str,
) -> dict[str, Any]:
    _validate_object_key(object_key)
    if not content_type or len(content_type) > 255:
        raise HTTPException(status_code=400, detail="Invalid content type.")

    client, bucket = _s3_client()
    try:
        result = await asyncio.to_thread(
            client.create_multipart_upload,
            Bucket=bucket,
            Key=object_key,
            ContentType=content_type,
        )
    except (ClientError, BotoCoreError) as exc:
        _raise_storage_error("create multipart upload", exc)

    upload_id = result.get("UploadId")
    if not upload_id:
        raise HTTPException(status_code=502, detail="Bunny did not return an upload ID.")

    return {"upload_id": upload_id, "object_key": object_key, "bucket": bucket}


async def create_presigned_upload_part_url(
    object_key: str,
    upload_id: str,
    part_number: int,
    expires_in: int = DEFAULT_PART_URL_EXPIRY,
) -> str:
    _validate_object_key(object_key)
    if not upload_id or not 1 <= part_number <= 10_000:
        raise HTTPException(status_code=400, detail="Invalid multipart upload part.")
    if not 60 <= expires_in <= 3600:
        raise HTTPException(status_code=400, detail="Invalid upload URL expiry.")

    client, bucket = _s3_client()
    try:
        return await asyncio.to_thread(
            client.generate_presigned_url,
            "upload_part",
            Params={
                "Bucket": bucket,
                "Key": object_key,
                "UploadId": upload_id,
                "PartNumber": part_number,
            },
            ExpiresIn=expires_in,
            HttpMethod="PUT",
        )
    except (ClientError, BotoCoreError) as exc:
        _raise_storage_error("create multipart part URL", exc)


async def complete_multipart_upload(
    object_key: str,
    upload_id: str,
    parts: list[dict[str, Any]],
) -> dict[str, Any]:
    _validate_object_key(object_key)
    if not upload_id or not parts:
        raise HTTPException(status_code=400, detail="Upload ID and parts are required.")

    normalized_parts: list[dict[str, Any]] = []
    seen_numbers: set[int] = set()

    for part in parts:
        try:
            number = int(
                part["PartNumber"] if "PartNumber" in part else part["part_number"]
            )
            etag = str(part["ETag"] if "ETag" in part else part["etag"]).strip()
        except (KeyError, TypeError, ValueError) as exc:
            raise HTTPException(
                status_code=400,
                detail="Invalid multipart part metadata.",
            ) from exc

        if not 1 <= number <= 10_000 or not etag or number in seen_numbers:
            raise HTTPException(
                status_code=400,
                detail="Invalid or duplicate multipart part.",
            )

        seen_numbers.add(number)
        normalized_parts.append({"PartNumber": number, "ETag": etag})

    normalized_parts.sort(key=lambda item: item["PartNumber"])
    if [p["PartNumber"] for p in normalized_parts] != list(
        range(1, len(normalized_parts) + 1)
    ):
        raise HTTPException(
            status_code=400,
            detail="Multipart part numbers must be continuous and start at 1.",
        )

    client, bucket = _s3_client()
    try:
        result = await asyncio.to_thread(
            client.complete_multipart_upload,
            Bucket=bucket,
            Key=object_key,
            UploadId=upload_id,
            MultipartUpload={"Parts": normalized_parts},
        )
    except (ClientError, BotoCoreError) as exc:
        _raise_storage_error("complete multipart upload", exc)

    return {
        "object_key": object_key,
        "bucket": bucket,
        "etag": result.get("ETag"),
        "location": result.get("Location"),
    }


async def abort_multipart_upload(object_key: str, upload_id: str) -> None:
    _validate_object_key(object_key)
    if not upload_id:
        raise HTTPException(status_code=400, detail="Upload ID is required.")

    client, bucket = _s3_client()
    try:
        await asyncio.to_thread(
            client.abort_multipart_upload,
            Bucket=bucket,
            Key=object_key,
            UploadId=upload_id,
        )
    except (ClientError, BotoCoreError) as exc:
        if isinstance(exc, ClientError) and exc.response.get("Error", {}).get("Code") in {
            "NoSuchUpload", "NotFound", "404"
        }:
            return
        _raise_storage_error("abort multipart upload", exc)


async def verify_uploaded_file(object_key: str) -> dict[str, Any]:
    _validate_object_key(object_key)
    client, bucket = _s3_client()
    try:
        result = await asyncio.to_thread(
            client.head_object,
            Bucket=bucket,
            Key=object_key,
        )
    except (ClientError, BotoCoreError) as exc:
        _raise_storage_error("verify uploaded file", exc)

    return {
        "object_key": object_key,
        "size_bytes": int(result.get("ContentLength", 0)),
        "content_type": result.get("ContentType"),
        "etag": result.get("ETag"),
    }


# ---------------------------------------------------------------------------
# LEGACY SUPABASE STANDARD UPLOAD
# Retained for existing thumbnails and other existing Supabase workflows.
# ---------------------------------------------------------------------------

async def upload_file(
    bucket: str,
    object_key: str,
    file_content: bytes,
    content_type: str,
) -> str:
    _validate_legacy_object(bucket, object_key)
    if not file_content:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    supabase_url, service_key = _storage_config()
    encoded_bucket = quote(bucket, safe="")
    encoded_key = quote(object_key, safe="/")
    url = (
        f"{supabase_url}/storage/v1/object/"
        f"{encoded_bucket}/{encoded_key}"
    )
    headers = {
        **_headers(service_key),
        "Content-Type": content_type or "application/octet-stream",
        "x-upsert": "false",
    }

    try:
        async with httpx.AsyncClient(timeout=120) as client:
            response = await client.post(url, content=file_content, headers=headers)
            response.raise_for_status()
    except httpx.HTTPStatusError as exc:
        logger.error(
            "[SUPABASE STORAGE] Standard upload failed: status=%s",
            exc.response.status_code,
        )
        raise HTTPException(
            status_code=502,
            detail="Supabase rejected the file upload.",
        ) from exc
    except httpx.RequestError as exc:
        logger.exception("[SUPABASE STORAGE] Connection error during standard upload.")
        raise HTTPException(
            status_code=502,
            detail="Could not connect to Supabase Storage.",
        ) from exc

    return object_key


# ---------------------------------------------------------------------------
# DELETE
# New lesson-resource objects are deleted from Bunny. Other buckets remain
# on Supabase. If a lesson-resource object is not found in Bunny, try Supabase
# to retain compatibility with documents uploaded before the migration.
# ---------------------------------------------------------------------------

async def _delete_supabase_file(bucket: str, object_key: str) -> None:
    supabase_url, service_key = _storage_config()
    encoded_bucket = quote(bucket, safe="")
    encoded_key = quote(object_key, safe="/")
    url = (
        f"{supabase_url}/storage/v1/object/"
        f"{encoded_bucket}/{encoded_key}"
    )

    try:
        async with httpx.AsyncClient(timeout=30) as client:
            response = await client.delete(url, headers=_headers(service_key))
            if response.status_code not in (200, 204):
                response.raise_for_status()
    except httpx.HTTPStatusError as exc:
        logger.error(
            "[SUPABASE STORAGE] Delete failed: status=%s",
            exc.response.status_code,
        )
        raise HTTPException(
            status_code=502,
            detail="Could not delete the file from Supabase Storage.",
        ) from exc
    except httpx.RequestError as exc:
        logger.exception("[SUPABASE STORAGE] Connection error during deletion.")
        raise HTTPException(
            status_code=502,
            detail="Could not connect to Supabase Storage.",
        ) from exc


async def delete_file(bucket: str, object_key: str) -> None:
    _validate_legacy_object(bucket, object_key)

    if bucket != LESSON_RESOURCE_BUCKET:
        await _delete_supabase_file(bucket, object_key)
        return

    try:
        client, configured_bucket = _s3_client()
        await asyncio.to_thread(
            client.delete_object,
            Bucket=configured_bucket,
            Key=object_key,
        )
    except HTTPException:
        raise
    except (ClientError, BotoCoreError) as exc:
        _raise_storage_error("delete file", exc)


# ---------------------------------------------------------------------------
# SIGNED DOWNLOAD URL
# For lesson resources, try Bunny first and fall back to Supabase only when
# Bunny reports that the object does not exist (legacy migrated content).
# ---------------------------------------------------------------------------

async def _create_supabase_signed_url(
    bucket: str,
    object_key: str,
    expires_in: int,
) -> str:
    supabase_url, service_key = _storage_config()
    encoded_bucket = quote(bucket, safe="")
    encoded_key = quote(object_key, safe="/")
    url = (
        f"{supabase_url}/storage/v1/object/sign/"
        f"{encoded_bucket}/{encoded_key}"
    )

    try:
        async with httpx.AsyncClient(timeout=30) as client:
            response = await client.post(
                url,
                headers={
                    **_headers(service_key),
                    "Content-Type": "application/json",
                },
                json={"expiresIn": expires_in},
            )
            response.raise_for_status()
            result = response.json()
    except httpx.HTTPStatusError as exc:
        logger.error(
            "[SUPABASE STORAGE] Signed download URL failed: status=%s",
            exc.response.status_code,
        )
        raise HTTPException(
            status_code=502,
            detail="Could not generate the private download link.",
        ) from exc
    except httpx.RequestError as exc:
        logger.exception(
            "[SUPABASE STORAGE] Connection error generating signed download URL."
        )
        raise HTTPException(
            status_code=502,
            detail="Could not connect to Supabase Storage.",
        ) from exc

    signed_path = result.get("signedURL") or result.get("signedUrl")
    if not signed_path:
        raise HTTPException(
            status_code=502,
            detail="Supabase returned an invalid signed URL.",
        )

    if signed_path.startswith(("http://", "https://")):
        return signed_path

    return (
        f"{supabase_url}/storage/v1"
        f"{signed_path if signed_path.startswith('/') else '/' + signed_path}"
    )


async def create_signed_url(
    bucket: str,
    object_key: str,
    expires_in: int = 300,
) -> str:
    if not 60 <= expires_in <= 3600:
        raise HTTPException(status_code=400, detail="Invalid signed URL expiry.")
    _validate_legacy_object(bucket, object_key)

    if bucket == LESSON_RESOURCE_BUCKET:
        try:
            client, configured_bucket = _s3_client()
            return await asyncio.to_thread(
                client.generate_presigned_url,
                "get_object",
                Params={"Bucket": configured_bucket, "Key": object_key},
                ExpiresIn=expires_in,
                HttpMethod="GET",
            )
        except HTTPException as exc:
            # Do not silently route a Bunny configuration error to Supabase.
            raise
        except (ClientError, BotoCoreError) as exc:
            code = (
                str(exc.response.get("Error", {}).get("Code", ""))
                if isinstance(exc, ClientError)
                else ""
            )
            if code not in {"NoSuchKey", "NotFound", "404"}:
                _raise_storage_error("create signed download URL", exc)
            logger.info(
                "[STORAGE] Lesson resource not found in Bunny; "
                "trying legacy Supabase object."
            )
            return await _create_supabase_signed_url(
                bucket, object_key, expires_in
            )

    return await _create_supabase_signed_url(bucket, object_key, expires_in)


# ---------------------------------------------------------------------------
# OPTIONAL PUBLIC CDN URL
# Only use this for objects intentionally served publicly through a Pull Zone.
# ---------------------------------------------------------------------------

async def create_public_url(object_key: str) -> str:
    _validate_object_key(object_key)
    settings = get_settings()
    pull_zone_url = (
        os.getenv("BUNNY_STORAGE_PULL_ZONE_URL")
        or getattr(settings, "bunny_storage_pull_zone_url", None)
        or ""
    ).strip().rstrip("/")

    if not pull_zone_url:
        raise HTTPException(
            status_code=503,
            detail="Bunny Storage Pull Zone URL is not configured.",
        )

    encoded_key = "/".join(
        quote(part, safe="") for part in object_key.split("/")
    )
    return f"{pull_zone_url}/{encoded_key}"
