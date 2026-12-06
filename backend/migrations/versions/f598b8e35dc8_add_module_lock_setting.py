
"""add module lock setting

Revision ID: f598b8e35dc8
Revises: 0001
Create Date: 2026-12-06 16:58:04.712152
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'f598b8e35dc8'
down_revision: Union[str, None] = '0001'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        'course_modules',
        sa.Column(
            'is_locked',
            sa.Boolean(),
            nullable=False,
            server_default=sa.false()
        )
    )

    # Remove the database-level default after existing rows are populated.
    op.alter_column(
        'course_modules',
        'is_locked',
        server_default=None
    )


def downgrade() -> None:
    op.drop_column('course_modules', 'is_locked')
