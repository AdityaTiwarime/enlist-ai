import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

Status = Literal["draft", "open", "closed"]
EmploymentType = Literal["full_time", "part_time", "contract", "internship"]


def clean_list(values: list[str]) -> list[str]:
    """Trim, drop blanks and case-insensitive duplicates, keep order."""
    seen: set[str] = set()
    out = []
    for v in values:
        v = " ".join(v.split())
        if v and v.lower() not in seen:
            seen.add(v.lower())
            out.append(v[:60])
    return out


class _JobFields(BaseModel):
    @field_validator("required_skills", "preferred_skills", "interview_rounds", check_fields=False)
    @classmethod
    def _clean(cls, value: list[str] | None) -> list[str] | None:
        return clean_list(value) if value is not None else None

    @model_validator(mode="after")
    def _experience(self):
        lo = getattr(self, "min_experience_years", None)
        hi = getattr(self, "max_experience_years", None)
        if lo is not None and hi is not None and lo > hi:
            raise ValueError("Minimum experience can't be more than maximum experience")
        return self


class JobCreate(_JobFields):
    title: str = Field(min_length=2, max_length=160)
    description: str = Field(default="", max_length=20_000)
    required_skills: list[str] = Field(default_factory=list, max_length=40)
    preferred_skills: list[str] = Field(default_factory=list, max_length=40)
    min_experience_years: int | None = Field(default=None, ge=0, le=50)
    max_experience_years: int | None = Field(default=None, ge=0, le=50)
    location: str | None = Field(default=None, max_length=120)
    employment_type: EmploymentType = "full_time"
    interview_rounds: list[str] = Field(default_factory=list, max_length=10)
    status: Status = "open"


class JobUpdate(_JobFields):
    title: str | None = Field(default=None, min_length=2, max_length=160)
    description: str | None = Field(default=None, max_length=20_000)
    required_skills: list[str] | None = Field(default=None, max_length=40)
    preferred_skills: list[str] | None = Field(default=None, max_length=40)
    min_experience_years: int | None = Field(default=None, ge=0, le=50)
    max_experience_years: int | None = Field(default=None, ge=0, le=50)
    location: str | None = Field(default=None, max_length=120)
    employment_type: EmploymentType | None = None
    interview_rounds: list[str] | None = Field(default=None, max_length=10)
    status: Status | None = None


class JobOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    description: str
    required_skills: list[str]
    preferred_skills: list[str]
    min_experience_years: int | None
    max_experience_years: int | None
    location: str | None
    employment_type: str
    interview_rounds: list[str]
    status: str
    created_at: datetime
    updated_at: datetime
    candidate_count: int = 0


class JobPage(BaseModel):
    items: list[JobOut]
    total: int
