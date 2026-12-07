import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

Status = Literal["active", "hired", "rejected", "withdrawn"]


class CandidateCreate(BaseModel):
    full_name: str = Field(min_length=1, max_length=120)
    email: EmailStr
    phone: str | None = Field(default=None, max_length=32, pattern=r"^[0-9+()\-\s]{6,32}$")
    location: str | None = Field(default=None, max_length=120)
    years_experience: int | None = Field(default=None, ge=0, le=60)
    source: str | None = Field(default=None, max_length=60)
    job_id: uuid.UUID | None = None

    @field_validator("email")
    @classmethod
    def lower_email(cls, value: str) -> str:
        return value.strip().lower()


class CandidateUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=1, max_length=120)
    email: EmailStr | None = None
    phone: str | None = Field(default=None, max_length=32, pattern=r"^[0-9+()\-\s]{6,32}$")
    location: str | None = Field(default=None, max_length=120)
    years_experience: int | None = Field(default=None, ge=0, le=60)
    source: str | None = Field(default=None, max_length=60)
    job_id: uuid.UUID | None = None
    status: Status | None = None

    @field_validator("email")
    @classmethod
    def lower_email(cls, value: str | None) -> str | None:
        return value.strip().lower() if value else value


class StageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    position: int
    is_terminal: bool
    candidate_count: int = 0


class SkillOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    name: str
    source: str
    verified: bool


class SkillIn(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    verified: bool = False


class SkillsUpdate(BaseModel):
    skills: list[SkillIn] = Field(max_length=100)


class ResumeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    filename: str
    content_type: str
    size_bytes: int
    parse_status: str
    created_at: datetime


class CandidateSummary(BaseModel):
    id: uuid.UUID
    full_name: str
    email: str
    phone: str | None
    location: str | None
    years_experience: int | None
    source: str | None
    status: str
    job_id: uuid.UUID | None
    job_title: str | None
    stage_id: uuid.UUID
    stage_name: str
    skills: list[str]
    created_at: datetime
    updated_at: datetime


class CandidatePage(BaseModel):
    items: list[CandidateSummary]
    total: int


class StageHistoryOut(BaseModel):
    from_stage: str | None
    to_stage: str
    moved_by_email: str | None
    note: str | None
    created_at: datetime


class NoteOut(BaseModel):
    id: uuid.UUID
    body: str
    author_email: str | None
    created_at: datetime


class CandidateDetail(CandidateSummary):
    skill_details: list[SkillOut]
    resume: ResumeOut | None
    resume_text_preview: str | None
    history: list[StageHistoryOut]
    notes: list[NoteOut]


class MoveStage(BaseModel):
    stage_id: uuid.UUID
    note: str | None = Field(default=None, max_length=500)


class NoteCreate(BaseModel):
    body: str = Field(min_length=1, max_length=5000)
