
import jwt
from jwt import PyJWKClient
from jwt.exceptions import PyJWKClientError, PyJWTError

from fastapi import HTTPException, status

from app.core.config import get_settings


_jwks_client: PyJWKClient | None = None
_jwks_client_url: str | None = None


def _get_jwks_client(url: str) -> PyJWKClient:
    global _jwks_client, _jwks_client_url

    if _jwks_client is None or _jwks_client_url != url:
        _jwks_client = PyJWKClient(
            url,
            cache_keys=True,
        )
        _jwks_client_url = url

    return _jwks_client


def decode_supabase_token(token: str) -> dict:
    """Verify a Supabase access token."""

    settings = get_settings()

    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if settings.supabase_jwks_url:
        expected_algorithms = ["ES256", "RS256"]
    elif settings.supabase_jwt_secret:
        expected_algorithms = ["HS256"]
    else:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication is not configured",
        )

    expected_issuer = None

    if settings.is_prod:
        if not settings.supabase_url:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Supabase URL is not configured",
            )

        expected_issuer = (
            f"{settings.supabase_url.rstrip('/')}/auth/v1"
        )

    try:
        if settings.supabase_jwks_url:
            client = _get_jwks_client(settings.supabase_jwks_url)
            signing_key = client.get_signing_key_from_jwt(token).key
        else:
            signing_key = settings.supabase_jwt_secret

        claims = jwt.decode(
            token,
            signing_key,
            algorithms=expected_algorithms,
            audience="authenticated",
            issuer=expected_issuer,
            options={
                "require": ["exp", "sub"],
                "verify_iss": expected_issuer is not None,
            },
        )

        return claims

    except HTTPException:
        raise

    except (PyJWTError, PyJWKClientError, ValueError, TypeError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
            headers={"WWW-Authenticate": "Bearer"},
        )
