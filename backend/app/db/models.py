"""Imports every model so Alembic and tests see all tables on Base.metadata."""

from app.modules.audit.models import AuditLog
from app.modules.auth.models import Organization, RefreshToken, User
from app.modules.candidates.models import (
    Candidate,
    CandidateNote,
    CandidateResume,
    CandidateSkill,
    CandidateStageHistory,
    HiringStage,
)
from app.modules.jobs.models import Job

__all__ = [
    "AuditLog",
    "Candidate",
    "CandidateNote",
    "CandidateResume",
    "CandidateSkill",
    "CandidateStageHistory",
    "HiringStage",
    "Job",
    "Organization",
    "RefreshToken",
    "User",
]
