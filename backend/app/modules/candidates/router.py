"""Candidates, resumes, skills, hiring pipeline and notes (Part 4.2 and 4.3).

Everyone in the organization can read candidates (interviewers need context). Admins and
recruiters create and change them. Interviewers can add notes. Every query is scoped to
the caller's organization; another organization's candidate looks like a missing one.
"""

import asyncio
import hashlib
import uuid
from datetime import UTC, datetime
from typing import Annotated, Literal

from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Query,
    Request,
    Response,
    UploadFile,
    status,
)
from sqlalchemy import Select, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_rate_limiter, get_session, get_settings_dep
from app.core.config import Settings
from app.core.rate_limit import Limit, RateLimiter
from app.modules.audit import service as audit
from app.modules.auth.deps import CurrentUser, require_roles
from app.modules.auth.models import User
from app.modules.auth.roles import HIRING_EDITORS
from app.modules.candidates import resumes
from app.modules.candidates.models import (
    Candidate,
    CandidateNote,
    CandidateResume,
    CandidateSkill,
    CandidateStageHistory,
    HiringStage,
)
from app.modules.candidates.schemas import (
    CandidateCreate,
    CandidateDetail,
    CandidatePage,
    CandidateSummary,
    CandidateUpdate,
    MoveStage,
    NoteCreate,
    NoteOut,
    ResumeOut,
    SkillOut,
    SkillsUpdate,
    StageHistoryOut,
    StageOut,
)
from app.modules.candidates.service import stages_for
from app.modules.candidates.storage import LocalStorage
from app.modules.jobs.models import Job

router = APIRouter(tags=["candidates"])
Session = Annotated[AsyncSession, Depends(get_session)]
Editor = Annotated[User, Depends(require_roles(*HIRING_EDITORS))]
SettingsDep = Annotated[Settings, Depends(get_settings_dep)]


def get_storage(request: Request) -> LocalStorage:
    return request.app.state.storage


StorageDep = Annotated[LocalStorage, Depends(get_storage)]

SORTS = {
    "newest": (Candidate.created_at.desc(),),
    "oldest": (Candidate.created_at.asc(),),
    "name": (func.lower(Candidate.full_name).asc(),),
    "updated": (Candidate.updated_at.desc(),),
}


def _not_found(what: str = "Candidate") -> HTTPException:
    return HTTPException(status.HTTP_404_NOT_FOUND, f"{what} not found")


async def get_candidate(session: AsyncSession, candidate_id: uuid.UUID, user: User) -> Candidate:
    candidate = await session.get(Candidate, candidate_id)
    if (
        candidate is None
        or candidate.organization_id != user.organization_id
        or candidate.archived_at
    ):
        raise _not_found()
    return candidate


async def _own_job(session: AsyncSession, job_id: uuid.UUID | None, user: User) -> None:
    if job_id is None:
        return
    job = await session.get(Job, job_id)
    if job is None or job.organization_id != user.organization_id or job.archived_at:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Unknown job position")


async def _own_stage(session: AsyncSession, stage_id: uuid.UUID, user: User) -> HiringStage:
    stage = await session.get(HiringStage, stage_id)
    if stage is None or stage.organization_id != user.organization_id:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Unknown hiring stage")
    return stage


def _summary_query(org_id: uuid.UUID) -> Select:
    return (
        select(Candidate, Job.title, HiringStage.name)
        .outerjoin(Job, Job.id == Candidate.job_id)
        .join(HiringStage, HiringStage.id == Candidate.stage_id)
        .where(Candidate.organization_id == org_id, Candidate.archived_at.is_(None))
    )


async def _skills_by_candidate(
    session: AsyncSession, ids: list[uuid.UUID]
) -> dict[uuid.UUID, list[str]]:
    if not ids:
        return {}
    rows = await session.execute(
        select(CandidateSkill.candidate_id, CandidateSkill.name)
        .where(CandidateSkill.candidate_id.in_(ids))
        .order_by(CandidateSkill.verified.desc(), CandidateSkill.name)
    )
    out: dict[uuid.UUID, list[str]] = {}
    for cid, name in rows.tuples():
        out.setdefault(cid, []).append(name)
    return out


def _summary(
    c: Candidate, job_title: str | None, stage_name: str, skills: list[str]
) -> CandidateSummary:
    return CandidateSummary(
        id=c.id,
        full_name=c.full_name,
        email=c.email,
        phone=c.phone,
        location=c.location,
        years_experience=c.years_experience,
        source=c.source,
        status=c.status,
        job_id=c.job_id,
        job_title=job_title,
        stage_id=c.stage_id,
        stage_name=stage_name,
        skills=skills,
        created_at=c.created_at,
        updated_at=c.updated_at,
    )


# --- hiring stages ------------------------------------------------------------------------


@router.get("/hiring-stages", response_model=list[StageOut])
async def list_stages(user: CurrentUser, session: Session) -> list[StageOut]:
    stages = await stages_for(session, user.organization_id)
    rows = await session.execute(
        select(Candidate.stage_id, func.count())
        .where(
            Candidate.organization_id == user.organization_id,
            Candidate.archived_at.is_(None),
            Candidate.status == "active",
        )
        .group_by(Candidate.stage_id)
    )
    counts = dict(rows.tuples().all())
    return [
        StageOut.model_validate(s).model_copy(update={"candidate_count": counts.get(s.id, 0)})
        for s in stages
    ]


# --- candidates ---------------------------------------------------------------------------


@router.get("/candidates", response_model=CandidatePage)
async def list_candidates(
    user: CurrentUser,
    session: Session,
    job_id: uuid.UUID | None = None,
    stage_id: uuid.UUID | None = None,
    status_filter: Annotated[
        Literal["active", "hired", "rejected", "withdrawn"] | None, Query(alias="status")
    ] = None,
    q: Annotated[str | None, Query(max_length=100)] = None,
    skill: Annotated[str | None, Query(max_length=60)] = None,
    sort: Literal["newest", "oldest", "name", "updated"] = "newest",
    limit: Annotated[int, Query(ge=1, le=100)] = 25,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> CandidatePage:
    query = _summary_query(user.organization_id)
    if job_id:
        query = query.where(Candidate.job_id == job_id)
    if stage_id:
        query = query.where(Candidate.stage_id == stage_id)
    if status_filter:
        query = query.where(Candidate.status == status_filter)
    if q:
        like = f"%{q.strip()}%"
        query = query.where(or_(Candidate.full_name.ilike(like), Candidate.email.ilike(like)))
    if skill:
        query = query.where(
            Candidate.id.in_(
                select(CandidateSkill.candidate_id).where(
                    func.lower(CandidateSkill.name) == skill.strip().lower()
                )
            )
        )
    total = await session.scalar(select(func.count()).select_from(query.subquery()))
    rows = (
        await session.execute(
            query.order_by(*SORTS[sort], Candidate.id).limit(limit).offset(offset)
        )
    ).all()
    skills = await _skills_by_candidate(session, [c.id for c, _, _ in rows])
    return CandidatePage(
        items=[_summary(c, title, stage, skills.get(c.id, [])) for c, title, stage in rows],
        total=total or 0,
    )


@router.post("/candidates", response_model=CandidateSummary, status_code=status.HTTP_201_CREATED)
async def create_candidate(
    body: CandidateCreate, request: Request, caller: Editor, session: Session
) -> CandidateSummary:
    await _own_job(session, body.job_id, caller)
    first_stage = (await stages_for(session, caller.organization_id))[0]
    candidate = Candidate(
        organization_id=caller.organization_id,
        stage_id=first_stage.id,
        created_by=caller.id,
        **body.model_dump(),
    )
    session.add(candidate)
    try:
        await session.flush()
    except IntegrityError:
        await session.rollback()
        raise HTTPException(
            status.HTTP_409_CONFLICT, "A candidate with this email already exists"
        ) from None
    session.add(
        CandidateStageHistory(
            organization_id=caller.organization_id,
            candidate_id=candidate.id,
            to_stage_id=first_stage.id,
            moved_by=caller.id,
            note="Added",
        )
    )
    audit.record(
        session,
        action="candidate.created",
        organization_id=caller.organization_id,
        actor_id=caller.id,
        request=request,
        target_type="candidate",
        target_id=candidate.id,
    )
    await session.commit()
    return await _read_summary(session, candidate.id, caller)


async def _read_summary(
    session: AsyncSession, candidate_id: uuid.UUID, user: User
) -> CandidateSummary:
    row = (
        await session.execute(
            _summary_query(user.organization_id).where(Candidate.id == candidate_id)
        )
    ).one_or_none()
    if row is None:
        raise _not_found()
    c, title, stage = row
    skills = await _skills_by_candidate(session, [c.id])
    return _summary(c, title, stage, skills.get(c.id, []))


@router.get("/candidates/{candidate_id}", response_model=CandidateDetail)
async def read_candidate(
    candidate_id: uuid.UUID, user: CurrentUser, session: Session
) -> CandidateDetail:
    summary = await _read_summary(session, candidate_id, user)
    skill_rows = (
        await session.scalars(
            select(CandidateSkill)
            .where(CandidateSkill.candidate_id == candidate_id)
            .order_by(CandidateSkill.verified.desc(), CandidateSkill.name)
        )
    ).all()
    resume = await session.scalar(
        select(CandidateResume)
        .where(CandidateResume.candidate_id == candidate_id)
        .order_by(CandidateResume.created_at.desc())
        .limit(1)
    )
    stage_names = {s.id: s.name for s in await stages_for(session, user.organization_id)}
    history_rows = await session.execute(
        select(CandidateStageHistory, User.email)
        .outerjoin(User, User.id == CandidateStageHistory.moved_by)
        .where(CandidateStageHistory.candidate_id == candidate_id)
        .order_by(CandidateStageHistory.created_at.desc())
    )
    note_rows = await session.execute(
        select(CandidateNote, User.email)
        .outerjoin(User, User.id == CandidateNote.author_id)
        .where(CandidateNote.candidate_id == candidate_id)
        .order_by(CandidateNote.created_at.desc())
    )
    return CandidateDetail(
        **summary.model_dump(),
        skill_details=[SkillOut.model_validate(s) for s in skill_rows],
        resume=ResumeOut.model_validate(resume) if resume else None,
        resume_text_preview=(resume.extracted_text or "")[:3000] or None if resume else None,
        history=[
            StageHistoryOut(
                from_stage=stage_names.get(h.from_stage_id) if h.from_stage_id else None,
                to_stage=stage_names.get(h.to_stage_id, "Unknown"),
                moved_by_email=email,
                note=h.note,
                created_at=h.created_at,
            )
            for h, email in history_rows.tuples()
        ],
        notes=[
            NoteOut(id=n.id, body=n.body, author_email=email, created_at=n.created_at)
            for n, email in note_rows.tuples()
        ],
    )


@router.patch("/candidates/{candidate_id}", response_model=CandidateSummary)
async def update_candidate(
    candidate_id: uuid.UUID,
    body: CandidateUpdate,
    request: Request,
    caller: Editor,
    session: Session,
) -> CandidateSummary:
    candidate = await get_candidate(session, candidate_id, caller)
    changes = body.model_dump(exclude_unset=True)
    if "job_id" in changes:
        await _own_job(session, changes["job_id"], caller)
    for key, value in changes.items():
        if value is None and key in ("full_name", "email", "status"):
            continue
        setattr(candidate, key, value)
    try:
        audit.record(
            session,
            action="candidate.updated",
            organization_id=caller.organization_id,
            actor_id=caller.id,
            request=request,
            target_type="candidate",
            target_id=candidate.id,
            details={"changed": sorted(changes)},
        )
        await session.commit()
    except IntegrityError:
        await session.rollback()
        raise HTTPException(
            status.HTTP_409_CONFLICT, "A candidate with this email already exists"
        ) from None
    return await _read_summary(session, candidate_id, caller)


@router.delete("/candidates/{candidate_id}", status_code=status.HTTP_204_NO_CONTENT)
async def archive_candidate(
    candidate_id: uuid.UUID, request: Request, caller: Editor, session: Session
) -> Response:
    candidate = await get_candidate(session, candidate_id, caller)
    candidate.archived_at = datetime.now(UTC)
    audit.record(
        session,
        action="candidate.archived",
        organization_id=caller.organization_id,
        actor_id=caller.id,
        request=request,
        target_type="candidate",
        target_id=candidate.id,
    )
    await session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- pipeline -----------------------------------------------------------------------------


@router.post("/candidates/{candidate_id}/stage", response_model=CandidateSummary)
async def move_stage(
    candidate_id: uuid.UUID, body: MoveStage, request: Request, caller: Editor, session: Session
) -> CandidateSummary:
    candidate = await get_candidate(session, candidate_id, caller)
    stage = await _own_stage(session, body.stage_id, caller)
    if stage.id == candidate.stage_id:
        raise HTTPException(status.HTTP_409_CONFLICT, "The candidate is already in this stage")
    session.add(
        CandidateStageHistory(
            organization_id=caller.organization_id,
            candidate_id=candidate.id,
            from_stage_id=candidate.stage_id,
            to_stage_id=stage.id,
            moved_by=caller.id,
            note=body.note,
        )
    )
    audit.record(
        session,
        action="candidate.stage_changed",
        organization_id=caller.organization_id,
        actor_id=caller.id,
        request=request,
        target_type="candidate",
        target_id=candidate.id,
        details={"from": str(candidate.stage_id), "to": str(stage.id), "stage": stage.name},
    )
    candidate.stage_id = stage.id
    await session.commit()
    return await _read_summary(session, candidate_id, caller)


# --- notes --------------------------------------------------------------------------------


@router.post(
    "/candidates/{candidate_id}/notes", response_model=NoteOut, status_code=status.HTTP_201_CREATED
)
async def add_note(
    candidate_id: uuid.UUID, body: NoteCreate, request: Request, user: CurrentUser, session: Session
) -> NoteOut:
    candidate = await get_candidate(session, candidate_id, user)
    note = CandidateNote(
        organization_id=user.organization_id,
        candidate_id=candidate.id,
        author_id=user.id,
        body=body.body.strip(),
    )
    session.add(note)
    await session.flush()
    audit.record(
        session,
        action="candidate.note_added",
        organization_id=user.organization_id,
        actor_id=user.id,
        request=request,
        target_type="candidate",
        target_id=candidate.id,
    )
    await session.commit()
    await session.refresh(note)
    return NoteOut(id=note.id, body=note.body, author_email=user.email, created_at=note.created_at)


# --- skills -------------------------------------------------------------------------------


@router.put("/candidates/{candidate_id}/skills", response_model=list[SkillOut])
async def replace_skills(
    candidate_id: uuid.UUID, body: SkillsUpdate, request: Request, caller: Editor, session: Session
) -> list[SkillOut]:
    """The recruiter's edited list replaces the current one. Skills that came from the
    resume keep that source; new ones are manual. Only a person can mark one verified."""
    candidate = await get_candidate(session, candidate_id, caller)
    existing = {
        s.name.lower(): s
        for s in (
            await session.scalars(
                select(CandidateSkill).where(CandidateSkill.candidate_id == candidate.id)
            )
        ).all()
    }
    wanted: dict[str, tuple[str, bool]] = {}
    for item in body.skills:
        name = " ".join(item.name.split())
        if name and name.lower() not in wanted:
            wanted[name.lower()] = (name, item.verified)
    for key, row in existing.items():
        if key not in wanted:
            await session.delete(row)
    for key, (name, verified) in wanted.items():
        if key in existing:
            existing[key].verified = verified
        else:
            session.add(
                CandidateSkill(
                    organization_id=caller.organization_id,
                    candidate_id=candidate.id,
                    name=name,
                    source="manual",
                    verified=verified,
                )
            )
    audit.record(
        session,
        action="candidate.skills_updated",
        organization_id=caller.organization_id,
        actor_id=caller.id,
        request=request,
        target_type="candidate",
        target_id=candidate.id,
        details={"count": len(wanted), "verified": sum(1 for _, v in wanted.values() if v)},
    )
    await session.commit()
    rows = await session.scalars(
        select(CandidateSkill)
        .where(CandidateSkill.candidate_id == candidate.id)
        .order_by(CandidateSkill.verified.desc(), CandidateSkill.name)
    )
    return [SkillOut.model_validate(s) for s in rows.all()]


# --- resumes ------------------------------------------------------------------------------


@router.post(
    "/candidates/{candidate_id}/resume",
    response_model=CandidateDetail,
    status_code=status.HTTP_201_CREATED,
)
async def upload_resume(
    candidate_id: uuid.UUID,
    file: UploadFile,
    request: Request,
    caller: Editor,
    session: Session,
    settings: SettingsDep,
    storage: StorageDep,
    limiter: Annotated[RateLimiter, Depends(get_rate_limiter)],
) -> CandidateDetail:
    candidate = await get_candidate(session, candidate_id, caller)
    decision = await limiter.hit(
        Limit("upload", settings.upload_rate_limit_per_user, 3600), str(caller.id)
    )
    if not decision.allowed:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Too many uploads. Try again later.")
    data = await file.read(settings.resume_max_bytes + 1)
    if len(data) > settings.resume_max_bytes:
        raise HTTPException(
            status.HTTP_413_CONTENT_TOO_LARGE,
            f"The resume is larger than {settings.resume_max_bytes // (1024 * 1024)} MB",
        )
    if not data:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "The file is empty")
    try:
        parsed = await asyncio.to_thread(resumes.extract_text, data)
    except resumes.ResumeError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(exc)) from None

    extension = "pdf" if parsed.content_type == resumes.PDF else "docx"
    key = f"{caller.organization_id}/{candidate.id}/{uuid.uuid4().hex}.{extension}"
    await asyncio.to_thread(storage.put, key, data)
    filename = (file.filename or f"resume.{extension}").replace("/", "_").replace("\\", "_")[-200:]
    resume = CandidateResume(
        organization_id=caller.organization_id,
        candidate_id=candidate.id,
        filename=filename,
        content_type=parsed.content_type,
        size_bytes=len(data),
        sha256=hashlib.sha256(data).hexdigest(),
        storage_key=key,
        extracted_text=parsed.text,
        parse_status="parsed" if parsed.text else "failed",
        uploaded_by=caller.id,
    )
    session.add(resume)

    # Suggestions only: unverified, and never overwriting what a recruiter already set.
    existing = {
        name.lower()
        for name in (
            await session.scalars(
                select(CandidateSkill.name).where(CandidateSkill.candidate_id == candidate.id)
            )
        ).all()
    }
    suggested = [s for s in resumes.suggest_skills(parsed.text) if s.lower() not in existing]
    for name in suggested:
        session.add(
            CandidateSkill(
                organization_id=caller.organization_id,
                candidate_id=candidate.id,
                name=name,
                source="resume_extracted",
                verified=False,
            )
        )
    audit.record(
        session,
        action="candidate.resume_uploaded",
        organization_id=caller.organization_id,
        actor_id=caller.id,
        request=request,
        target_type="candidate",
        target_id=candidate.id,
        details={
            "size_bytes": len(data),
            "parse_status": resume.parse_status,
            "skills_suggested": len(suggested),
        },
    )
    await session.commit()
    return await read_candidate(candidate_id, caller, session)


@router.get("/candidates/{candidate_id}/resume")
async def download_resume(
    candidate_id: uuid.UUID, user: CurrentUser, session: Session, storage: StorageDep
) -> Response:
    await get_candidate(session, candidate_id, user)
    resume = await session.scalar(
        select(CandidateResume)
        .where(CandidateResume.candidate_id == candidate_id)
        .order_by(CandidateResume.created_at.desc())
        .limit(1)
    )
    if resume is None:
        raise _not_found("Resume")
    try:
        data = await asyncio.to_thread(storage.get, resume.storage_key)
    except FileNotFoundError:
        raise _not_found("Resume") from None
    safe = "".join(ch for ch in resume.filename if ch.isalnum() or ch in "._- ")[:100] or "resume"
    return Response(
        content=data,
        media_type=resume.content_type,
        headers={"Content-Disposition": f'attachment; filename="{safe}"'},
    )
