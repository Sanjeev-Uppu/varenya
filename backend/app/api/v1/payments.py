
import hashlib
import hmac
import json
import logging
from decimal import Decimal
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.db import get_db
from app.core.deps import current_user
from app.models import (
    Course,
    CourseStatus,
    Enrollment,
    Payment,
    PaymentStatus,
    PaymentWebhook,
    Profile,
)

router = APIRouter(prefix="/payments", tags=["payments"])
logger = logging.getLogger(__name__)


class CreateOrderIn(BaseModel):
    course_id: UUID


class VerifyPaymentIn(BaseModel):
    razorpay_order_id: str = Field(min_length=1, max_length=100)
    razorpay_payment_id: str = Field(min_length=1, max_length=100)
    razorpay_signature: str = Field(min_length=1, max_length=200)


def get_razorpay_settings():
    settings = get_settings()

    if not settings.razorpay_key_id or not settings.razorpay_key_secret:
        raise HTTPException(
            status_code=503,
            detail="Payment service is not configured.",
        )

    return settings


def verify_checkout_signature(
    order_id: str,
    payment_id: str,
    signature: str,
    secret: str,
) -> bool:
    message = f"{order_id}|{payment_id}".encode("utf-8")

    expected = hmac.new(
        secret.encode("utf-8"),
        message,
        hashlib.sha256,
    ).hexdigest()

    return hmac.compare_digest(expected, signature)


def verify_webhook_signature(
    body: bytes,
    signature: str,
    secret: str,
) -> bool:
    expected = hmac.new(
        secret.encode("utf-8"),
        body,
        hashlib.sha256,
    ).hexdigest()

    return hmac.compare_digest(expected, signature)


async def fetch_razorpay_payment(payment_id: str, settings):
    """Fetch payment directly from Razorpay to confirm its actual status."""

    try:
        async with httpx.AsyncClient(timeout=20) as client:
            response = await client.get(
                f"https://api.razorpay.com/v1/payments/{payment_id}",
                auth=(
                    settings.razorpay_key_id,
                    settings.razorpay_key_secret,
                ),
            )

            response.raise_for_status()
            return response.json()

    except httpx.HTTPStatusError:
        logger.exception("Razorpay payment lookup failed.")
        raise HTTPException(
            status_code=502,
            detail="Unable to verify payment with payment provider.",
        )

    except httpx.HTTPError:
        logger.exception("Razorpay connection failed.")
        raise HTTPException(
            status_code=502,
            detail="Payment provider is temporarily unavailable.",
        )


async def activate_enrollment(
    db: AsyncSession,
    payment: Payment,
):
    """Mark a verified payment paid and grant course access exactly once."""

    if payment.status == PaymentStatus.paid:
        return

    payment.status = PaymentStatus.paid

    enrollment = await db.scalar(
        select(Enrollment).where(
            Enrollment.user_id == payment.user_id,
            Enrollment.course_id == payment.course_id,
        )
    )

    if enrollment:
        enrollment.is_active = True
        enrollment.payment_id = payment.id
    else:
        db.add(
            Enrollment(
                user_id=payment.user_id,
                course_id=payment.course_id,
                payment_id=payment.id,
                is_active=True,
            )
        )

    course = await db.get(Course, payment.course_id)

    if course:
        course.enrollment_count += 1

    await db.flush()


@router.post("/create-order")
async def create_order(
    body: CreateOrderIn,
    user: Profile = Depends(current_user),
    db: AsyncSession = Depends(get_db),
):
    settings = get_razorpay_settings()

    course = await db.scalar(
        select(Course).where(
            Course.id == body.course_id,
            Course.status == CourseStatus.published,
            Course.deleted_at.is_(None),
        )
    )

    if not course:
        raise HTTPException(404, "Course not found.")

    existing_enrollment = await db.scalar(
        select(Enrollment).where(
            Enrollment.user_id == user.id,
            Enrollment.course_id == course.id,
            Enrollment.is_active.is_(True),
        )
    )

    if existing_enrollment:
        raise HTTPException(
            status_code=409,
            detail="You are already enrolled in this course.",
        )

    amount = course.discount_price or course.price

    if amount <= Decimal("0"):
        raise HTTPException(
            status_code=400,
            detail="This course does not require payment.",
        )

    # Razorpay expects the amount in the smallest currency unit.
    amount_paise = int(amount * 100)

    payload = {
        "amount": amount_paise,
        "currency": course.currency,
        "receipt": f"course_{course.id}_{user.id}"[:40],
        "notes": {
            "course_id": str(course.id),
            "user_id": str(user.id),
        },
    }

    try:
        async with httpx.AsyncClient(timeout=20) as client:
            response = await client.post(
                "https://api.razorpay.com/v1/orders",
                auth=(
                    settings.razorpay_key_id,
                    settings.razorpay_key_secret,
                ),
                json=payload,
            )

            response.raise_for_status()
            order = response.json()

    except httpx.HTTPStatusError:
        logger.exception("Razorpay order creation failed.")
        raise HTTPException(
            status_code=502,
            detail="Unable to create payment order.",
        )

    except httpx.HTTPError:
        logger.exception("Razorpay connection failed.")
        raise HTTPException(
            status_code=502,
            detail="Payment provider is temporarily unavailable.",
        )

    payment = Payment(
        user_id=user.id,
        course_id=course.id,
        provider="razorpay",
        provider_order_id=order["id"],
        amount=amount,
        currency=course.currency,
        status=PaymentStatus.created,
    )

    db.add(payment)
    await db.flush()

    return {
        "key_id": settings.razorpay_key_id,
        "order_id": order["id"],
        "amount": order["amount"],
        "currency": order["currency"],
        "course_name": course.title,
    }


@router.post("/verify")
async def verify_payment(
    body: VerifyPaymentIn,
    user: Profile = Depends(current_user),
    db: AsyncSession = Depends(get_db),
):
    settings = get_razorpay_settings()

    if not verify_checkout_signature(
        body.razorpay_order_id,
        body.razorpay_payment_id,
        body.razorpay_signature,
        settings.razorpay_key_secret,
    ):
        raise HTTPException(
            status_code=400,
            detail="Invalid payment signature.",
        )

    payment = await db.scalar(
        select(Payment).where(
            Payment.provider_order_id == body.razorpay_order_id,
            Payment.user_id == user.id,
            Payment.provider == "razorpay",
        )
    )

    if not payment:
        raise HTTPException(404, "Payment order not found.")

    if payment.status == PaymentStatus.paid:
        return {"status": "paid", "message": "Course access is active."}

    razorpay_payment = await fetch_razorpay_payment(
        body.razorpay_payment_id,
        settings,
    )

    # A valid signature alone is not enough: confirm capture with Razorpay.
    expected_amount = int(payment.amount * 100)

    if (
        razorpay_payment.get("order_id") != body.razorpay_order_id
        or razorpay_payment.get("status") != "captured"
        or razorpay_payment.get("amount") != expected_amount
        or razorpay_payment.get("currency") != payment.currency
    ):
        raise HTTPException(
            status_code=400,
            detail="Payment has not been successfully captured.",
        )

    payment.provider_payment_id = body.razorpay_payment_id

    await activate_enrollment(db, payment)

    return {
        "status": "paid",
        "message": "Payment verified. Course access is active.",
    }


@router.post("/webhook")
async def razorpay_webhook(
    request: Request,
    x_razorpay_signature: str | None = Header(default=None),
    x_razorpay_event_id: str | None = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    settings = get_settings()

    if not settings.razorpay_webhook_secret:
        raise HTTPException(
            status_code=503,
            detail="Webhook secret is not configured.",
        )

    if not x_razorpay_signature:
        raise HTTPException(400, "Missing webhook signature.")

    raw_body = await request.body()

    if not verify_webhook_signature(
        raw_body,
        x_razorpay_signature,
        settings.razorpay_webhook_secret,
    ):
        raise HTTPException(400, "Invalid webhook signature.")

    try:
        payload = json.loads(raw_body)
    except json.JSONDecodeError:
        raise HTTPException(400, "Invalid webhook payload.")

    event_id = (
        x_razorpay_event_id
        or hashlib.sha256(raw_body).hexdigest()
    )

    existing_event = await db.scalar(
        select(PaymentWebhook).where(
            PaymentWebhook.event_id == event_id
        )
    )

    if existing_event:
        return {"status": "received"}

    event_type = payload.get("event", "")

    webhook_record = PaymentWebhook(
        provider="razorpay",
        event_id=event_id,
        event_type=event_type,
        payload=payload,
        processed=False,
    )

    db.add(webhook_record)
    await db.flush()

    if event_type != "payment.captured":
        webhook_record.processed = True
        return {"status": "received"}

    payment_entity = (
        payload.get("payload", {})
        .get("payment", {})
        .get("entity", {})
    )

    order_id = payment_entity.get("order_id")
    payment_id = payment_entity.get("id")

    if not order_id or not payment_id:
        raise HTTPException(400, "Invalid captured payment data.")

    payment = await db.scalar(
        select(Payment).where(
            Payment.provider_order_id == order_id,
            Payment.provider == "razorpay",
        )
    )

    if not payment:
        raise HTTPException(404, "Payment order not found.")

    if (
        payment_entity.get("amount") != int(payment.amount * 100)
        or payment_entity.get("currency") != payment.currency
    ):
        raise HTTPException(400, "Payment amount or currency mismatch.")

    payment.provider_payment_id = payment_id

    await activate_enrollment(db, payment)

    webhook_record.processed = True

    return {"status": "received"}
