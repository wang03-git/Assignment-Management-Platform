"""Knowledge favorites."""

import sqlalchemy as sa
from alembic import op

revision = "12bf30bb2be1"
down_revision = "7f20dd5f51fb"


def upgrade() -> None:
    op.add_column(
        "kb", sa.Column("is_starred", sa.Boolean(), nullable=False, server_default="0")
    )
    op.create_index(
        "ix_kb_starred", "kb", ["user_id", "deleted_at", "is_starred", "created_at"]
    )


def downgrade() -> None:
    op.drop_index("ix_kb_starred", table_name="kb")
    op.drop_column("kb", "is_starred")
