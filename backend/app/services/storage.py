from urllib.parse import quote

import httpx
from fastapi import HTTPException

from app.core.config import get_settings


def _storage_config():
    settings = get_settings()

    supabase_url = settings.supabase_url.rstrip("/")
    service_key = settings.supabase_service_role_key.strip()

    if not supabase_url or not service_key:
        raise HTTPException(
            status_code=503,
            detail="Supabase Storage is not configured.",
        )

    return supabase_url, service_key


def _headers(service_key: str) -> dict:
    return {
        "Authorization": f"Bearer {service_key}",
        "apikey": service_key,
    }


async def upload_file(
    bucket: str,
    object_key: str,
    file_content: bytes,
    content_type: str,
) -> str:
    supabase_url, service_key = _storage_config()

    if not file_content:
        raise HTTPException(
            status_code=400,
            detail="Uploaded file is empty.",
        )

    encoded_key = quote(object_key, safe="/")
    url = (
        f"{supabase_url}/storage/v1/object/"
        f"{bucket}/{encoded_key}"
    )

    headers = {
        **_headers(service_key),
        "Content-Type": content_type,
        "x-upsert": "false",
    }

    try:
        async with httpx.AsyncClient(timeout=120) as client:
            response = await client.post(
                url,
                content=file_content,
                headers=headers,
            )

            response.raise_for_status()

    except httpx.HTTPStatusError as exc:
        raise HTTPException(
            status_code=502,
            detail="Supabase rejected the file upload.",
        ) from exc

    except httpx.RequestError as exc:
        raise HTTPException(
            status_code=502,
            detail="Could not connect to Supabase Storage.",
        ) from exc

    return object_key


async def delete_file(
    bucket: str,
    object_key: str,
) -> None:
    supabase_url, service_key = _storage_config()

    encoded_key = quote(object_key, safe="/")
    url = (
        f"{supabase_url}/storage/v1/object/"
        f"{bucket}/{encoded_key}"
    )

    try:
        async with httpx.AsyncClient(timeout=30) as client:
            response = await client.delete(
                url,
                headers=_headers(service_key),
            )

            if response.status_code not in (200, 204):
                response.raise_for_status()

    except httpx.HTTPStatusError as exc:
        raise HTTPException(
            status_code=502,
            detail="Could not delete the file from Supabase Storage.",
        ) from exc

    except httpx.RequestError as exc:
        raise HTTPException(
            status_code=502,
            detail="Could not connect to Supabase Storage.",
        ) from exc


async def create_signed_url(
    bucket: str,
    object_key: str,
    expires_in: int = 300,
) -> str:
    if not 60 <= expires_in <= 3600:
        raise HTTPException(
            status_code=400,
            detail="Invalid signed URL expiry.",
        )

    supabase_url, service_key = _storage_config()

    encoded_key = quote(object_key, safe="/")
    url = (
        f"{supabase_url}/storage/v1/object/sign/"
        f"{bucket}/{encoded_key}"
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
        raise HTTPException(
            status_code=502,
            detail="Could not generate the private download link.",
        ) from exc

    except httpx.RequestError as exc:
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

    if signed_path.startswith("http://") or signed_path.startswith("https://"):
        return signed_path

    return f"{supabase_url}/storage/v1{signed_path if signed_path.startswith('/') else '/' + signed_path}"