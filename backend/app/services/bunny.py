
import hashlib
import logging
import time
from urllib.parse import urlencode

import httpx
from fastapi import HTTPException, UploadFile, status

from app.core.config import get_settings


logger = logging.getLogger(__name__)

BUNNY_API_BASE = "https://video.bunnycdn.com"
BUNNY_TUS_ENDPOINT = f"{BUNNY_API_BASE}/tusupload"

# 24 hours gives enough time for large uploads and interrupted connections.
BUNNY_TUS_EXPIRY_SECONDS = 86400


def generate_bunny_playback_url(video_id: str) -> dict:
    settings = get_settings()

    library_id = settings.bunny_stream_library_id.strip()
    token_key = settings.bunny_stream_token_auth_key.strip()

    if not library_id or not token_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Bunny Stream playback is not configured",
        )

    if not video_id or len(video_id) > 200:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid video ID",
        )

    expiry_seconds = settings.bunny_stream_token_expiry_seconds

    if not 60 <= expiry_seconds <= 900:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Invalid Bunny playback token expiry configuration",
        )

    expires = int(time.time()) + expiry_seconds

    token_payload = f"{token_key}{video_id}{expires}"

    token = hashlib.sha256(
        token_payload.encode("utf-8")
    ).hexdigest()

    base_url = (
        f"https://player.mediadelivery.net/embed/"
        f"{library_id}/{video_id}"
    )

    playback_url = (
        f"{base_url}?"
        + urlencode(
            {
                "token": token,
                "expires": expires,
            }
        )
    )

    return {
        "playback_url": playback_url,
        "expires": expires,
        "expires_in": expiry_seconds,
    }


def _bunny_config():
    settings = get_settings()

    library_id = settings.bunny_stream_library_id.strip()
    api_key = settings.bunny_stream_api_key.strip()

    if not library_id or not api_key:
        logger.error(
            "Bunny Stream configuration is incomplete. "
            "Library configured: %s, API key configured: %s",
            bool(library_id),
            bool(api_key),
        )

        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Bunny Stream upload is not configured",
        )

    # Safe diagnostics: never log the API key itself.
    logger.info(
        "Bunny configuration loaded. Library ID: %s, "
        "API key present: %s, API key length: %s",
        library_id,
        bool(api_key),
        len(api_key),
    )

    return library_id, api_key


def _bunny_headers(api_key: str) -> dict:
    return {
        "AccessKey": api_key,
        "Accept": "application/json",
    }


def _handle_bunny_http_error(
    exc: httpx.HTTPStatusError,
    operation: str,
):
    response = exc.response

    logger.error(
        "Bunny Stream %s failed. Status: %s, Response: %s",
        operation,
        response.status_code,
        response.text[:1000],
    )

    raise HTTPException(
        status_code=status.HTTP_502_BAD_GATEWAY,
        detail=(
            f"Bunny Stream {operation} failed "
            f"(HTTP {response.status_code}). "
            "Check backend logs for details."
        ),
    ) from exc


async def create_bunny_video(title: str) -> str:
    library_id, api_key = _bunny_config()

    if not title or not title.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Video title is required",
        )

    url = f"{BUNNY_API_BASE}/library/{library_id}/videos"

    try:
        async with httpx.AsyncClient(timeout=30) as client:
            response = await client.post(
                url,
                headers={
                    **_bunny_headers(api_key),
                    "Content-Type": "application/json",
                },
                json={
                    "title": title.strip()[:200],
                },
            )

            response.raise_for_status()
            result = response.json()

    except httpx.HTTPStatusError as exc:
        _handle_bunny_http_error(exc, "video creation")

    except (httpx.RequestError, ValueError) as exc:
        logger.exception(
            "Bunny Stream video creation communication failed."
        )

        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not communicate with Bunny Stream",
        ) from exc

    video_id = result.get("guid")

    if not video_id:
        logger.error(
            "Bunny Stream did not return a video GUID. Response: %s",
            str(result)[:1000],
        )

        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Bunny Stream did not return a video ID",
        )

    logger.info(
        "Bunny Stream video created successfully. Video ID: %s",
        video_id,
    )

    return video_id


def generate_bunny_tus_credentials(
    video_id: str,
    expiry_seconds: int = BUNNY_TUS_EXPIRY_SECONDS,
) -> dict:
    """
    Generate temporary authorization for a direct browser-to-Bunny
    TUS upload.

    The Bunny API key is used only on the backend.
    The browser receives the signed authorization values.
    """

    library_id, api_key = _bunny_config()

    if not video_id or len(video_id) > 200:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid Bunny video ID",
        )

    if not 3600 <= expiry_seconds <= 604800:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="TUS upload expiry must be between 1 hour and 7 days",
        )

    expires = int(time.time()) + expiry_seconds

    signature_payload = (
        f"{library_id}{api_key}{expires}{video_id}"
    )

    signature = hashlib.sha256(
        signature_payload.encode("utf-8")
    ).hexdigest()

    return {
        "video_id": video_id,
        "library_id": library_id,
        "endpoint": BUNNY_TUS_ENDPOINT,
        "signature": signature,
        "expires": expires,
        "expires_in": expiry_seconds,
    }


async def upload_bunny_video(
    video_id: str,
    file: UploadFile,
) -> None:
    """
    Legacy backend-proxied upload.
    Retained for compatibility while the frontend migrates to TUS.
    """

    library_id, api_key = _bunny_config()

    if not video_id or len(video_id) > 200:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid Bunny video ID",
        )

    url = (
        f"{BUNNY_API_BASE}/library/{library_id}/videos/"
        f"{video_id}"
    )

    async def file_chunks():
        while True:
            chunk = await file.read(1024 * 1024)

            if not chunk:
                break

            yield chunk

    try:
        async with httpx.AsyncClient(timeout=None) as client:
            async with client.stream(
                "PUT",
                url,
                headers={
                    **_bunny_headers(api_key),
                    "Content-Type": "application/octet-stream",
                },
                content=file_chunks(),
            ) as response:
                response.raise_for_status()

        logger.info(
            "Bunny Stream video uploaded successfully. Video ID: %s",
            video_id,
        )

    except httpx.HTTPStatusError as exc:
        _handle_bunny_http_error(exc, "video upload")

    except httpx.RequestError as exc:
        logger.exception(
            "Bunny Stream video upload communication failed."
        )

        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Video upload to Bunny Stream failed",
        ) from exc

    finally:
        await file.close()


async def create_and_upload_bunny_video(
    title: str,
    file: UploadFile,
) -> str:

    video_id = await create_bunny_video(title)

    await upload_bunny_video(
        video_id=video_id,
        file=file,
    )

    return video_id
