import logging
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from app.api.v1 import admin, me, public, messages, payments
from app.core.config import get_settings
from app.core.db import engine

settings = get_settings()
logging.basicConfig(level=logging.INFO, format='{"t":"%(asctime)s","lvl":"%(levelname)s","msg":"%(message)s"}')
log = logging.getLogger("varenya")

app = FastAPI(title="Varenya Creators API", version="0.1.0",
              docs_url=None if settings.is_prod else "/docs",
              redoc_url=None, openapi_url=None if settings.is_prod else "/openapi.json")
app.add_middleware(CORSMiddleware, allow_origins=settings.cors_list, allow_credentials=True,
                   allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"], allow_headers=["Authorization", "Content-Type"])


@app.middleware("http")
async def security_headers(request: Request, call_next):
    resp = await call_next(request)
    resp.headers.update({"X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY",
                         "Referrer-Policy": "strict-origin-when-cross-origin",
                         "Strict-Transport-Security": "max-age=31536000; includeSubDomains"})
    return resp


@app.exception_handler(Exception)
async def unhandled(request: Request, exc: Exception):
    log.exception("unhandled error on %s", request.url.path)
    return JSONResponse({"detail": "Something went wrong on our side."}, status_code=500)


for r in (
    public.router,
    me.router,
    admin.router,
    messages.router,
    payments.router,
):
    app.include_router(r, prefix="/api/v1")


@app.get("/health")
async def health():
    async with engine.connect() as c:
        await c.execute(text("SELECT 1"))
    return {"status": "ok"}
