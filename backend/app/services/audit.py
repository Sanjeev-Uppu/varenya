import uuid
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.db import utcnow
from app.models import AuditLog


async def audit(db: AsyncSession, actor_id: uuid.UUID | None, action: str, entity: str,
                entity_id: str | None = None, **detail):
    db.add(AuditLog(created_at=utcnow(), actor_id=actor_id, action=action, entity=entity,
                    entity_id=entity_id, detail=detail))
