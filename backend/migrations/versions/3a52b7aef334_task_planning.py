"""Task planning and board indexes."""

import sqlalchemy as sa
from alembic import op

revision = "3a52b7aef334"
down_revision = "12bf30bb2be1"


def upgrade() -> None:
    op.add_column(
        "tasks",
        sa.Column("estimated_min", sa.Integer(), nullable=False, server_default="0"),
    )
    op.add_column(
        "tasks", sa.Column("is_focus", sa.Boolean(), nullable=False, server_default="0")
    )
    op.add_column("tasks", sa.Column("project_id", sa.String()))
    op.create_index(
        "ix_tasks_board", "tasks", ["user_id", "deleted_at", "status", "created_at"]
    )
    op.create_index("ix_tasks_project", "tasks", ["user_id", "project_id"])


def downgrade() -> None:
    op.drop_index("ix_tasks_project", table_name="tasks")
    op.drop_index("ix_tasks_board", table_name="tasks")
    for column in ("project_id", "estimated_min", "is_focus"):
        op.drop_column("tasks", column)
