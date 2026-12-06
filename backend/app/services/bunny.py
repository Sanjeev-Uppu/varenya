
import hashlib
import time
from urllib.parse import urlencode

from fastapi import HTTPException, status

from app.core.config import get_settings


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

    # Keep playback authorization short-lived.
    if not 60 <= expiry_seconds <= 900:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Invalid Bunny playback token expiry configuration",
        )

    expires = int(time.time()) + expiry_seconds

    # Bunny Embed View Token Authentication:
    # SHA256(token_security_key + video_id + expires)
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
