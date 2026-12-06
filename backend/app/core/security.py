import jwt
from jwt import PyJWKClient
from fastapi import HTTPException, status
from app.core.config import get_settings

_jwks_client: PyJWKClient | None = None


def decode_supabase_token(token: str) -> dict:
    """Verify signature, expiry and audience of a Supabase access token."""
    s = get_settings()
    global _jwks_client
    try:
        if s.supabase_jwks_url:
            _jwks_client = _jwks_client or PyJWKClient(s.supabase_jwks_url, cache_keys=True)
            key = _jwks_client.get_signing_key_from_jwt(token).key
            algs = ["ES256", "RS256"]
        elif s.supabase_jwt_secret:
            key, algs = s.supabase_jwt_secret, ["HS256"]
        else:
            raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Authentication is not configured")
        return jwt.decode(token, key, algorithms=algs, audience="authenticated",
                          options={"require": ["exp", "sub"]})
    except HTTPException:
        raise
    except jwt.PyJWTError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired token",
                            headers={"WWW-Authenticate": "Bearer"})
