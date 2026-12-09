
import uuid

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import get_settings
from app.core.db import get_db
from app.core.security import decode_supabase_token
from app.models import Profile, Role, UserRole


bearer = HTTPBearer(auto_error=False)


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

    # Validate the Supabase user ID.
    try:
        user_id = uuid.UUID(claims["sub"])
    except (KeyError, ValueError, TypeError, AttributeError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid user identity",
            headers={"WWW-Authenticate": "Bearer"},
        )

    email = (claims.get("email") or "").strip().lower()

    if not email:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Email missing from authentication token",
        )

    metadata = claims.get("user_metadata") or {}

    if not isinstance(metadata, dict):
        metadata = {}

    settings = get_settings()
    admin_email = settings.admin_email.strip().lower()

    # Only the configured email receives admin access.
    expected_role = (
        Role.admin
        if admin_email and email == admin_email
        else Role.student
    )

    # Load the existing profile and its roles together.
    result = await db.execute(
        select(Profile)
        .where(Profile.id == user_id)
        .options(selectinload(Profile.roles))
    )

    user = result.scalar_one_or_none()

    if user is None:
        user = Profile(
            id=user_id,
            email=email,
            full_name=metadata.get("full_name") or "",
        )

        user.roles = [
            UserRole(role=expected_role)
        ]

        db.add(user)

        try:
            await db.flush()

        except IntegrityError:
            await db.rollback()

            # Another request may have created the profile simultaneously.
            result = await db.execute(
                select(Profile)
                .where(Profile.id == user_id)
                .options(selectinload(Profile.roles))
            )

            user = result.scalar_one_or_none()

            if user is None:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Unable to create user profile",
                )

    # Synchronize existing accounts too.
    # This promotes the configured admin account even if it was
    # originally registered as a student.
    existing_roles = {
        user_role.role for user_role in user.roles
    }

    if existing_roles != {expected_role}:
        user.roles = [
            UserRole(role=expected_role)
        ]

    # Keep the profile email synchronized with Supabase.
    user.email = email

    await db.flush()

    if not user.is_active or user.deleted_at is not None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is suspended",
        )

    return user

async def optional_current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: AsyncSession = Depends(get_db),
) -> Profile | None:
    """
    Return the authenticated user when a valid token is supplied.
    Allow guests when no token is supplied.
    """
    if creds is None:
        return None

    return await current_user(creds=creds, db=db)
def require_roles(*roles: Role):
    async def checker(
        user: Profile = Depends(current_user),
    ) -> Profile:
        user_roles = {
            user_role.role for user_role in user.roles
        }

        if not user_roles.intersection(roles):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Insufficient permissions",
            )

        return user

    return checker


# Only the admin role can access admin APIs.
require_admin = require_roles(Role.admin)

# Staff access is also restricted to admin.
require_staff = require_roles(Role.admin)
