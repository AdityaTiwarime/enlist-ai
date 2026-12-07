import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.candidates.models import DEFAULT_STAGES, HiringStage


async def create_default_stages(session: AsyncSession, organization_id: uuid.UUID) -> None:
    """Applied → Screening → Assessment → Technical → Managerial → Final Decision."""
    for position, (name, terminal) in enumerate(DEFAULT_STAGES):
        session.add(
            HiringStage(
                organization_id=organization_id, name=name, position=position, is_terminal=terminal
            )
        )


async def stages_for(session: AsyncSession, organization_id: uuid.UUID) -> list[HiringStage]:
    rows = await session.scalars(
        select(HiringStage)
        .where(HiringStage.organization_id == organization_id)
        .order_by(HiringStage.position)
    )
    return list(rows.all())
