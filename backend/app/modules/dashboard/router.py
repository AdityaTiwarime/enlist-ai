"""Recruiter dashboard numbers for the caller's organization."""

from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_session
from app.modules.auth.deps import CurrentUser
from app.modules.candidates.models import Candidate, CandidateStageHistory, HiringStage
from app.modules.jobs.models import Job

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


class StageCount(BaseModel):
    stage_id: str
    name: str
    count: int


class RecentMove(BaseModel):
    candidate_id: str
    candidate_name: str
    to_stage: str
    created_at: datetime


class DashboardSummary(BaseModel):
    open_jobs: int
    active_candidates: int
    candidates_added_7d: int
    hired: int
    pipeline: list[StageCount]
    recent_activity: list[RecentMove]


@router.get("/summary", response_model=DashboardSummary)
async def summary(
    user: CurrentUser, session: Annotated[AsyncSession, Depends(get_session)]
) -> DashboardSummary:
    org = user.organization_id
    live = (Candidate.organization_id == org, Candidate.archived_at.is_(None))
    open_jobs = await session.scalar(
        select(func.count()).where(
            Job.organization_id == org, Job.status == "open", Job.archived_at.is_(None)
        )
    )
    active = await session.scalar(select(func.count()).where(*live, Candidate.status == "active"))
    added = await session.scalar(
        select(func.count()).where(
            *live, Candidate.created_at >= datetime.now(UTC) - timedelta(days=7)
        )
    )
    hired = await session.scalar(select(func.count()).where(*live, Candidate.status == "hired"))
    stage_rows = await session.execute(
        select(HiringStage.id, HiringStage.name, func.count(Candidate.id))
        .outerjoin(
            Candidate,
            (Candidate.stage_id == HiringStage.id)
            & (Candidate.archived_at.is_(None))
            & (Candidate.status == "active"),
        )
        .where(HiringStage.organization_id == org)
        .group_by(HiringStage.id, HiringStage.name, HiringStage.position)
        .order_by(HiringStage.position)
    )
    recent = await session.execute(
        select(
            Candidate.id, Candidate.full_name, HiringStage.name, CandidateStageHistory.created_at
        )
        .join(Candidate, Candidate.id == CandidateStageHistory.candidate_id)
        .join(HiringStage, HiringStage.id == CandidateStageHistory.to_stage_id)
        .where(CandidateStageHistory.organization_id == org, Candidate.archived_at.is_(None))
        .order_by(CandidateStageHistory.created_at.desc())
        .limit(8)
    )
    return DashboardSummary(
        open_jobs=open_jobs or 0,
        active_candidates=active or 0,
        candidates_added_7d=added or 0,
        hired=hired or 0,
        pipeline=[StageCount(stage_id=str(i), name=n, count=c) for i, n, c in stage_rows.tuples()],
        recent_activity=[
            RecentMove(candidate_id=str(i), candidate_name=n, to_stage=s, created_at=t)
            for i, n, s, t in recent.tuples()
        ],
    )
