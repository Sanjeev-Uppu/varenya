
import uuid

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.db import get_db
from app.core.security import decode_supabase_token
from app.models import Profile, Role, UserRole


bearer = HTTPBearer(auto_error=False)

ADMIN_ROLES = (
    Role.super_admin,
    Role.admin,
)


async def current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: AsyncSession = Depends(get_db),
) -> Profile:
    if creds is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
            headers={"WWW-Authenticate": "Bearer"},
        )

    claims = decode_supabase_token(creds.credentials)

    # Validate the Supabase subject before using it as a database ID.
    try:
        user_id = uuid.UUID(claims["sub"])
    except (KeyError, ValueError, TypeError, AttributeError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid user identity",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user = await db.get(Profile, user_id)

    if user is None:
        email = (claims.get("email") or "").strip().lower()

        metadata = claims.get("user_metadata") or {}

        if not isinstance(metadata, dict):
            metadata = {}

        full_name = metadata.get("full_name") or ""

        settings = get_settings()
        super_admin_email = settings.super_admin_email.strip().lower()

        user = Profile(
            id=user_id,
            email=email,
            full_name=full_name,
        )

        user.roles = [
            UserRole(role=Role.student),
        ]

        # Bootstrap the configured super-admin account on first login.
        if super_admin_email and email == super_admin_email:
            user.roles.append(
                UserRole(role=Role.super_admin)
            )

        db.add(user)

        try:
            await db.flush()
        except Exception:
            # Avoid continuing with a failed SQLAlchemy transaction.
            await db.rollback()

            # Another request may have provisioned this profile concurrently.
            user = await db.get(Profile, user_id)

            if user is None:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Unable to provision user profile",
                )

    if not user.is_active or user.deleted_at is not None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is suspended",
        )

    return user


def require_roles(*roles: Role):
    async def checker(
        user: Profile = Depends(current_user),
    ) -> Profile:
        user_roles = {user_role.role for user_role in user.roles}

        if not user_roles.intersection(roles):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Insufficient permissions",
            )

        return user

    return checker


require_admin = require_roles(*ADMIN_ROLES)

require_staff = require_roles(
    Role.super_admin,
    Role.admin,
    Role.instructor,
)
