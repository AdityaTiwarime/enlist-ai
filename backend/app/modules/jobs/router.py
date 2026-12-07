"""Job positions (Part 4.1). Everyone in the organization can read them; admins and
recruiters create and change them. Deleting archives, so candidate history stays intact."""

import uuid
from datetime import UTC, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_session
from app.modules.audit import service as audit
from app.modules.auth.deps import CurrentUser, require_roles
from app.modules.auth.models import User
from app.modules.auth.roles import HIRING_EDITORS
from app.modules.candidates.models import Candidate
from app.modules.jobs.models import Job
from app.modules.jobs.schemas import JobCreate, JobOut, JobPage, JobUpdate

router = APIRouter(prefix="/jobs", tags=["jobs"])
Session = Annotated[AsyncSession, Depends(get_session)]
Editor = Annotated[User, Depends(require_roles(*HIRING_EDITORS))]


async def get_job(session: AsyncSession, job_id: uuid.UUID, user: User) -> Job:
    job = await session.get(Job, job_id)
    # Another organization's job looks exactly like a missing one.
    if job is None or job.organization_id != user.organization_id or job.archived_at:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Job not found")
    return job


async def _counts(session: AsyncSession, job_ids: list[uuid.UUID]) -> dict[uuid.UUID, int]:
    if not job_ids:
        return {}
    rows = await session.execute(
        select(Candidate.job_id, func.count())
        .where(Candidate.job_id.in_(job_ids), Candidate.archived_at.is_(None))
        .group_by(Candidate.job_id)
    )
    return dict(rows.tuples().all())


@router.get("", response_model=JobPage)
async def list_jobs(
    user: CurrentUser,
    session: Session,
    status_filter: Annotated[
        Literal["draft", "open", "closed"] | None, Query(alias="status")
    ] = None,
    q: Annotated[str | None, Query(max_length=100)] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> JobPage:
    filters = [Job.organization_id == user.organization_id, Job.archived_at.is_(None)]
    if status_filter:
        filters.append(Job.status == status_filter)
    if q:
        like = f"%{q.strip()}%"
        filters.append(or_(Job.title.ilike(like), Job.location.ilike(like)))
    total = await session.scalar(select(func.count()).select_from(Job).where(*filters))
    jobs = (
        await session.scalars(
            select(Job).where(*filters).order_by(Job.created_at.desc()).limit(limit).offset(offset)
        )
    ).all()
    counts = await _counts(session, [j.id for j in jobs])
    items = [
        JobOut.model_validate(j).model_copy(update={"candidate_count": counts.get(j.id, 0)})
        for j in jobs
    ]
    return JobPage(items=items, total=total or 0)


@router.post("", response_model=JobOut, status_code=status.HTTP_201_CREATED)
async def create_job(body: JobCreate, request: Request, caller: Editor, session: Session) -> JobOut:
    job = Job(organization_id=caller.organization_id, created_by=caller.id, **body.model_dump())
    session.add(job)
    await session.flush()
    audit.record(
        session,
        action="job.created",
        organization_id=caller.organization_id,
        actor_id=caller.id,
        request=request,
        target_type="job",
        target_id=job.id,
        details={"title": job.title},
    )
    await session.commit()
    await session.refresh(job)
    return JobOut.model_validate(job)


@router.get("/{job_id}", response_model=JobOut)
async def read_job(job_id: uuid.UUID, user: CurrentUser, session: Session) -> JobOut:
    job = await get_job(session, job_id, user)
    counts = await _counts(session, [job.id])
    return JobOut.model_validate(job).model_copy(update={"candidate_count": counts.get(job.id, 0)})


@router.patch("/{job_id}", response_model=JobOut)
async def update_job(
    job_id: uuid.UUID, body: JobUpdate, request: Request, caller: Editor, session: Session
) -> JobOut:
    job = await get_job(session, job_id, caller)
    changes = body.model_dump(exclude_unset=True)
    for key, value in changes.items():
        if value is None and key not in (
            "location",
            "min_experience_years",
            "max_experience_years",
        ):
            continue  # required fields can't be cleared
        setattr(job, key, value)
    if (
        job.min_experience_years is not None
        and job.max_experience_years is not None
        and job.min_experience_years > job.max_experience_years
    ):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "Minimum experience can't be more than maximum experience",
        )
    audit.record(
        session,
        action="job.updated",
        organization_id=caller.organization_id,
        actor_id=caller.id,
        request=request,
        target_type="job",
        target_id=job.id,
        details={"changed": sorted(changes)},
    )
    await session.commit()
    await session.refresh(job)  # updated_at is set by the database
    return await read_job(job_id, caller, session)


@router.delete("/{job_id}", status_code=status.HTTP_204_NO_CONTENT)
async def archive_job(
    job_id: uuid.UUID, request: Request, caller: Editor, session: Session
) -> Response:
    job = await get_job(session, job_id, caller)
    job.archived_at = datetime.now(UTC)
    job.status = "closed"
    audit.record(
        session,
        action="job.archived",
        organization_id=caller.organization_id,
        actor_id=caller.id,
        request=request,
        target_type="job",
        target_id=job.id,
    )
    await session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
