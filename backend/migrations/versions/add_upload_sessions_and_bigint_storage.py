
"""Add upload sessions and support large storage assets.

Revision ID: a72c9e41d5b0
Revises: 6061f1ada620
"""

from alembic import op
import sqlalchemy as sa


revision = "a72c9e41d5b0"
down_revision = "6061f1ada620"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.alter_column(
        "storage_assets",
        "size_bytes",
        existing_type=sa.Integer(),
        type_=sa.BigInteger(),
        existing_nullable=False,
        existing_server_default=None,
    )

    op.create_table(
        "upload_sessions",
        sa.Column("id", sa.Uuid(), primary_key=True, nullable=False),
        sa.Column("lesson_id", sa.Uuid(), nullable=False),
        sa.Column("uploaded_by", sa.Uuid(), nullable=True),
        sa.Column("provider", sa.String(length=30), nullable=False),
        sa.Column("upload_type", sa.String(length=30), nullable=False),
        sa.Column("provider_upload_id", sa.String(length=1000), nullable=True),
        sa.Column("object_key", sa.String(length=600), nullable=True),
        sa.Column("filename", sa.String(length=300), nullable=False),
        sa.Column("content_type", sa.String(length=120), nullable=False),
        sa.Column("expected_size_bytes", sa.BigInteger(), nullable=False),
        sa.Column(
            "status",
            sa.String(length=20),
            nullable=False,
            server_default="pending",
        ),
        sa.Column("idempotency_key", sa.String(length=100), nullable=False),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["lesson_id"],
            ["course_lessons.id"],
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["uploaded_by"],
            ["profiles.id"],
            ondelete="SET NULL",
        ),
        sa.UniqueConstraint(
            "idempotency_key",
            name="uq_upload_sessions_idempotency_key",
        ),
    )

    op.create_index(
        "ix_upload_sessions_lesson_id",
        "upload_sessions",
        ["lesson_id"],
    )
    op.create_index(
        "ix_upload_sessions_uploaded_by",
        "upload_sessions",
        ["uploaded_by"],
    )
    op.create_index(
        "ix_upload_sessions_status",
        "upload_sessions",
        ["status"],
    )
    op.create_index(
        "ix_upload_sessions_lesson_status",
        "upload_sessions",
        ["lesson_id", "status"],
    )
    op.create_index(
        "ix_upload_sessions_user_status",
        "upload_sessions",
        ["uploaded_by", "status"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_upload_sessions_user_status",
        table_name="upload_sessions",
    )
    op.drop_index(
        "ix_upload_sessions_lesson_status",
        table_name="upload_sessions",
    )
    op.drop_index(
        "ix_upload_sessions_status",
        table_name="upload_sessions",
    )
    op.drop_index(
        "ix_upload_sessions_uploaded_by",
        table_name="upload_sessions",
    )
    op.drop_index(
        "ix_upload_sessions_lesson_id",
        table_name="upload_sessions",
    )
    op.drop_table("upload_sessions")

    op.alter_column(
        "storage_assets",
        "size_bytes",
        existing_type=sa.BigInteger(),
        type_=sa.Integer(),
        existing_nullable=False,
        existing_server_default=None,
    )
