import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import get_db
from app.core.deps import current_user, require_admin
from app.models import (
    Conversation,
    Message,
    MessageRead,
    Notification,
    Profile,
    Role,
    UserRole,
)
from app.schemas import (
    ConversationCreate,
    ConversationOut,
    ConversationStatusUpdate,
    MessageCreate,
    MessageOut,
    NotificationOut,
    Page,
)


router = APIRouter(tags=["messaging"])


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


async def get_conversation(
    db: AsyncSession,
    conversation_id: uuid.UUID,
) -> Conversation:
    result = await db.execute(
        select(Conversation).where(
            Conversation.id == conversation_id
        )
    )
    conversation = result.scalar_one_or_none()

    if conversation is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found",
        )

    return conversation


async def ensure_student_access(
    conversation: Conversation,
    user: Profile,
) -> None:
    if conversation.student_id != user.id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found",
        )


async def create_notification(
    db: AsyncSession,
    *,
    user_id: uuid.UUID,
    conversation_id: uuid.UUID,
    notification_type: str,
    title: str,
    body: str,
) -> None:
    db.add(
        Notification(
            user_id=user_id,
            conversation_id=conversation_id,
            notification_type=notification_type,
            title=title,
            body=body[:500],
        )
    )


async def notify_admins(
    db: AsyncSession,
    *,
    conversation_id: uuid.UUID,
    title: str,
    body: str,
) -> None:
    result = await db.execute(
        select(UserRole.user_id).where(
            UserRole.role.in_([Role.admin, Role.super_admin])
        )
    )

    admin_ids = set(result.scalars().all())

    for admin_id in admin_ids:
        await create_notification(
            db,
            user_id=admin_id,
            conversation_id=conversation_id,
            notification_type="new_message",
            title=title,
            body=body,
        )

async def mark_conversation_messages_read(
    db: AsyncSession,
    *,
    conversation_id: uuid.UUID,
    user_id: uuid.UUID,
) -> None:
    """
    Mark all incoming messages in this conversation as read
    by the current user.
    """

    result = await db.execute(
        select(Message.id).where(
            Message.conversation_id == conversation_id,
            Message.sender_id != user_id,
            ~select(MessageRead.message_id).where(
                MessageRead.message_id == Message.id,
                MessageRead.user_id == user_id,
            ).exists(),
        )
    )

    message_ids = result.scalars().all()

    for message_id in message_ids:
        db.add(
            MessageRead(
                message_id=message_id,
                user_id=user_id,
                read_at=utcnow(),
            )
        )


async def send_message(
    db: AsyncSession,
    *,
    conversation: Conversation,
    sender: Profile,
    body: str,
    sender_is_admin: bool,
) -> Message:
    clean_body = body.strip()

    if not clean_body:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Message cannot be empty",
        )

    if len(clean_body) > 5000:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Message cannot exceed 5000 characters",
        )

    message = Message(
        conversation_id=conversation.id,
        sender_id=sender.id,
        body=clean_body,
    )

    db.add(message)

    conversation.last_message_at = utcnow()

    # A new reply reopens a resolved conversation.
    if conversation.status == "resolved":
        conversation.status = "open"

    if sender_is_admin:
        await create_notification(
            db,
            user_id=conversation.student_id,
            conversation_id=conversation.id,
            notification_type="new_message",
            title="New reply from Varenya Creators",
            body=clean_body,
        )
    else:
        await notify_admins(
            db,
            conversation_id=conversation.id,
            title="New student message",
            body=clean_body,
        )

    await db.flush()

    return message


# =========================================================
# STUDENT ENDPOINTS
# =========================================================

@router.post(
    "/messages/conversations",
    response_model=ConversationOut,
    status_code=status.HTTP_201_CREATED,
)
async def create_conversation(
    payload: ConversationCreate,
    user: Profile = Depends(current_user),
    db: AsyncSession = Depends(get_db),
):
    subject = payload.subject.strip()
    body = payload.message.strip()

    if len(subject) < 3:
        raise HTTPException(
            status_code=422,
            detail="Subject must contain at least 3 characters",
        )

    if not body:
        raise HTTPException(
            status_code=422,
            detail="Message cannot be empty",
        )

    conversation = Conversation(
        student_id=user.id,
        subject=subject,
        status="open",
        last_message_at=utcnow(),
    )

    db.add(conversation)
    await db.flush()

    await send_message(
        db,
        conversation=conversation,
        sender=user,
        body=body,
        sender_is_admin=False,
    )

    await db.flush()

    return conversation


@router.get(
    "/messages/conversations",
    response_model=Page[ConversationOut],
)
async def list_student_conversations(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    user: Profile = Depends(current_user),
    db: AsyncSession = Depends(get_db),
):
    base_query = select(Conversation).where(
        Conversation.student_id == user.id
    )

    total_result = await db.execute(
        select(func.count()).select_from(
            base_query.subquery()
        )
    )
    total = total_result.scalar_one()

    result = await db.execute(
        base_query
        .order_by(Conversation.last_message_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    )

    return Page(
        items=result.scalars().all(),
        total=total,
        page=page,
        page_size=page_size,
    )


@router.get(
    "/messages/conversations/{conversation_id}/messages",
    response_model=list[MessageOut],
)
async def list_student_messages(
    conversation_id: uuid.UUID,
    user: Profile = Depends(current_user),
    db: AsyncSession = Depends(get_db),
):
    conversation = await get_conversation(
        db,
        conversation_id,
    )

    await ensure_student_access(conversation, user)

    await mark_conversation_messages_read(
        db,
        conversation_id=conversation.id,
        user_id=user.id,
    )

    result = await db.execute(
        select(Message)
        .where(Message.conversation_id == conversation.id)
        .order_by(Message.created_at.asc())
    )

    return result.scalars().all()


@router.post(
    "/messages/conversations/{conversation_id}/messages",
    response_model=MessageOut,
    status_code=status.HTTP_201_CREATED,
)
async def student_send_message(
    conversation_id: uuid.UUID,
    payload: MessageCreate,
    user: Profile = Depends(current_user),
    db: AsyncSession = Depends(get_db),
):
    conversation = await get_conversation(
        db,
        conversation_id,
    )

    await ensure_student_access(conversation, user)

    message = await send_message(
        db,
        conversation=conversation,
        sender=user,
        body=payload.body,
        sender_is_admin=False,
    )

    return message


# =========================================================
# ADMIN ENDPOINTS
# =========================================================

@router.get(
    "/admin/messages/conversations",
    response_model=Page[ConversationOut],
)
async def list_admin_conversations(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    conversation_status: str | None = Query(
        None,
        alias="status",
        pattern="^(open|resolved)$",
    ),
    _: Profile = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    base_query = (
        select(Conversation, Profile)
        .join(Profile, Profile.id == Conversation.student_id)
    )

    if conversation_status:
        base_query = base_query.where(
            Conversation.status == conversation_status
        )

    count_query = select(func.count()).select_from(
        base_query.subquery()
    )
    total = (await db.execute(count_query)).scalar_one()

    result = await db.execute(
        base_query
        .order_by(Conversation.last_message_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    )

    items = []
    for conversation, student in result.all():
        items.append({
            "id": conversation.id,
            "student_id": conversation.student_id,
            "subject": conversation.subject,
            "status": conversation.status,
            "last_message_at": conversation.last_message_at,
            "created_at": conversation.created_at,
            "student_name": student.full_name,
            "student_email": student.email,
        })

    return Page(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
    )

@router.get(
    "/admin/messages/conversations/{conversation_id}/messages",
    response_model=list[MessageOut],
)
async def list_admin_messages(
    conversation_id: uuid.UUID,
    user: Profile = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    conversation = await get_conversation(
        db,
        conversation_id,
    )

    await mark_conversation_messages_read(
        db,
        conversation_id=conversation.id,
        user_id=user.id,
    )

    result = await db.execute(
        select(Message)
        .where(Message.conversation_id == conversation.id)
        .order_by(Message.created_at.asc())
    )

    return result.scalars().all()


@router.post(
    "/admin/messages/conversations/{conversation_id}/messages",
    response_model=MessageOut,
    status_code=status.HTTP_201_CREATED,
)
async def admin_send_message(
    conversation_id: uuid.UUID,
    payload: MessageCreate,
    user: Profile = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    conversation = await get_conversation(
        db,
        conversation_id,
    )

    message = await send_message(
        db,
        conversation=conversation,
        sender=user,
        body=payload.body,
        sender_is_admin=True,
    )

    return message


@router.patch(
    "/admin/messages/conversations/{conversation_id}/status",
    response_model=ConversationOut,
)
async def update_conversation_status(
    conversation_id: uuid.UUID,
    payload: ConversationStatusUpdate,
    _: Profile = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    conversation = await get_conversation(db, conversation_id)

    old_status = conversation.status
    new_status = payload.status

    if old_status != new_status:
        conversation.status = new_status

        if new_status == "resolved":
            title = "Your query has been resolved"
            body = (
                f'Your query "{conversation.subject}" has been marked '
                "as resolved by the Varenya Creators team."
            )
            notification_type = "query_resolved"
        else:
            title = "Your query has been reopened"
            body = (
                f'Your query "{conversation.subject}" has been reopened '
                "by the Varenya Creators team."
            )
            notification_type = "query_reopened"

        await create_notification(
            db,
            user_id=conversation.student_id,
            conversation_id=conversation.id,
            notification_type=notification_type,
            title=title,
            body=body,
        )

        await db.flush()

    return conversation


# =========================================================
# NOTIFICATIONS
# =========================================================

@router.get(
    "/messages/notifications",
    response_model=Page[NotificationOut],
)
async def list_notifications(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    user: Profile = Depends(current_user),
    db: AsyncSession = Depends(get_db),
):
    base_query = select(Notification).where(
        Notification.user_id == user.id
    )

    total_result = await db.execute(
        select(func.count()).select_from(
            base_query.subquery()
        )
    )
    total = total_result.scalar_one()

    result = await db.execute(
        base_query
        .order_by(Notification.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    )

    return Page(
        items=result.scalars().all(),
        total=total,
        page=page,
        page_size=page_size,
    )


@router.patch(
    "/messages/notifications/{notification_id}/read",
    response_model=NotificationOut,
)
async def mark_notification_read(
    notification_id: uuid.UUID,
    user: Profile = Depends(current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Notification).where(
            Notification.id == notification_id,
            Notification.user_id == user.id,
        )
    )

    notification = result.scalar_one_or_none()

    if notification is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Notification not found",
        )

    if notification.read_at is None:
        notification.read_at = utcnow()

    await db.flush()

    return notification


@router.patch("/messages/notifications/read-all")
async def mark_all_notifications_read(
    user: Profile = Depends(current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Notification).where(
            Notification.user_id == user.id,
            Notification.read_at.is_(None),
        )
    )

    notifications = result.scalars().all()
    read_time = utcnow()

    for notification in notifications:
        notification.read_at = read_time

    await db.flush()

    return {
        "message": "Notifications marked as read",
        "updated": len(notifications),
    }


# =========================================================
# UNREAD COUNTS
# =========================================================

@router.get("/messages/unread-count")
async def get_unread_count(
    user: Profile = Depends(current_user),
    db: AsyncSession = Depends(get_db),
):
    unread_messages_query = (
        select(func.count(Message.id))
        .join(
            Conversation,
            Conversation.id == Message.conversation_id,
        )
        .where(
            Message.sender_id != user.id,
            ~select(MessageRead.message_id).where(
                MessageRead.message_id == Message.id,
                MessageRead.user_id == user.id,
            ).exists(),
        )
    )

    user_roles = {role.role for role in user.roles}
    is_admin = Role.admin in user_roles

    if not is_admin:
        unread_messages_query = unread_messages_query.where(
            Conversation.student_id == user.id
        )

    unread_messages_result = await db.execute(
        unread_messages_query
    )

    unread_notifications_result = await db.execute(
        select(func.count(Notification.id)).where(
            Notification.user_id == user.id,
            Notification.read_at.is_(None),
        )
    )

    return {
        "unread_messages": unread_messages_result.scalar_one(),
        "unread_notifications": unread_notifications_result.scalar_one(),
    }