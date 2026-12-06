
import os
import tempfile
import uuid
import time

_db = os.path.join(tempfile.mkdtemp(), "test.db")

os.environ.update(
    DATABASE_URL=f"sqlite+aiosqlite:///{_db}",
    SUPABASE_JWT_SECRET="test-secret-test-secret-test-secret-123",
    SUPABASE_JWKS_URL="",
    ADMIN_EMAIL="boss@example.com",
    APP_ENV="test",
)

import jwt
import pytest
import pytest_asyncio

from httpx import ASGITransport, AsyncClient

from app.core.db import Base, engine
from app.main import app


def token(
    email="stu@example.com",
    uid=None,
    exp=3600,
    secret=None,
    aud="authenticated",
):
    uid = uid or str(uuid.uuid5(uuid.NAMESPACE_DNS, email))

    return jwt.encode(
        {
            "sub": uid,
            "email": email,
            "aud": aud,
            "exp": int(time.time()) + exp,
        },
        secret or os.environ["SUPABASE_JWT_SECRET"],
        algorithm="HS256",
    )


def auth(email="stu@example.com", **kw):
    return {
        "Authorization": f"Bearer {token(email, **kw)}"
    }


@pytest_asyncio.fixture(autouse=True)
async def fresh_db():
    async with engine.begin() as c:
        await c.run_sync(Base.metadata.drop_all)
        await c.run_sync(Base.metadata.create_all)

    yield


@pytest_asyncio.fixture
async def client():
    async with AsyncClient(
        transport=ASGITransport(app=app),
        base_url="http://t",
    ) as c:
        yield c


@pytest_asyncio.fixture
async def admin(client):
    h = auth("boss@example.com")

    await client.get("/api/v1/me", headers=h)

    return h
