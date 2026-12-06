import uuid
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.config import get_settings
from app.core.db import get_db
from app.core.security import decode_supabase_token
from app.models import Profile, Role, UserRole

bearer = HTTPBearer(auto_error=False)
ADMIN_ROLES = (Role.super_admin, Role.admin)


async def current_user(creds: HTTPAuthorizationCredentials | None = Depends(bearer),
                       db: AsyncSession = Depends(get_db)) -> Profile:
    if not creds:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not authenticated",
                            headers={"WWW-Authenticate": "Bearer"})
    claims = decode_supabase_token(creds.credentials)
    uid = uuid.UUID(claims["sub"])
    user = await db.get(Profile, uid)
    if user is None:  # first request after Supabase sign-up: provision the profile
        email = (claims.get("email") or "").lower()
        meta = claims.get("user_metadata") or {}
        user = Profile(id=uid, email=email, full_name=meta.get("full_name", ""))
        user.roles = [UserRole(role=Role.student)]
        sa = get_settings().super_admin_email.lower()
        if sa and email == sa:
            user.roles.append(UserRole(role=Role.super_admin))
        db.add(user)
        await db.flush()
    if not user.is_active or user.deleted_at:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Account is suspended")
    return user


def require_roles(*roles: Role):
    async def checker(user: Profile = Depends(current_user)) -> Profile:
        if not {r.role for r in user.roles} & set(roles):
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Insufficient permissions")
        return user
    return checker


require_admin = require_roles(*ADMIN_ROLES)
require_staff = require_roles(Role.super_admin, Role.admin, Role.instructor)
