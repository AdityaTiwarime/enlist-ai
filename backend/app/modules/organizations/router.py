"""The caller's organization and its members (Part 3.1).

Members are recruiters, interviewers and admins. Org admins invite them with a first
password (email invitations come with the notification system in Phase 8).
"""

import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_session
from app.modules.audit import service as audit
from app.modules.auth.deps import CurrentUser, require_roles
from app.modules.auth.models import Organization, User
from app.modules.auth.roles import Role
from app.modules.auth.schemas import OrganizationOut, PasswordRules, UserOut
from app.modules.auth.security import hash_password_async
from app.modules.auth.service import email_taken, revoke_all_for_user

router = APIRouter(prefix="/organizations", tags=["organizations"])
Session = Annotated[AsyncSession, Depends(get_session)]
OrgAdmin = Annotated[User, Depends(require_roles(Role.ORG_ADMIN))]
RoleName = Literal["org_admin", "recruiter", "interviewer"]


class OrganizationUpdate(BaseModel):
    name: str = Field(min_length=2, max_length=120)


class MemberCreate(PasswordRules):
    full_name: str = Field(min_length=1, max_length=120)
    role: RoleName


class MemberUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=1, max_length=120)
    role: RoleName | None = None
    is_active: bool | None = None


@router.get("/current", response_model=OrganizationOut)
async def current_organization(user: CurrentUser, session: Session) -> Organization:
    return await session.get(Organization, user.organization_id)


@router.patch("/current", response_model=OrganizationOut)
async def update_organization(
    body: OrganizationUpdate, request: Request, caller: OrgAdmin, session: Session
) -> Organization:
    org = await session.get(Organization, caller.organization_id)
    org.name = body.name.strip()
    audit.record(
        session,
        action="organization.updated",
        organization_id=org.id,
        actor_id=caller.id,
        request=request,
        target_type="organization",
        target_id=org.id,
        details={"name": org.name},
    )
    await session.commit()
    await session.refresh(org)
    return org


@router.get("/members", response_model=list[UserOut])
async def list_members(user: CurrentUser, session: Session) -> list[User]:
    rows = await session.scalars(
        select(User)
        .where(User.organization_id == user.organization_id)
        .order_by(User.is_active.desc(), func.lower(User.full_name))
    )
    return list(rows.all())


@router.post("/members", response_model=UserOut, status_code=status.HTTP_201_CREATED)
async def add_member(
    body: MemberCreate, request: Request, caller: OrgAdmin, session: Session
) -> User:
    if await email_taken(session, body.email):
        raise HTTPException(status.HTTP_409_CONFLICT, "An account with this email already exists")
    member = User(
        organization_id=caller.organization_id,
        email=body.email,
        full_name=body.full_name.strip(),
        password_hash=await hash_password_async(body.password),
        role=body.role,
    )
    session.add(member)
    await session.flush()
    audit.record(
        session,
        action="member.added",
        organization_id=caller.organization_id,
        actor_id=caller.id,
        request=request,
        target_type="user",
        target_id=member.id,
        details={"email": member.email, "role": member.role},
    )
    await session.commit()
    await session.refresh(member)
    return member


@router.patch("/members/{user_id}", response_model=UserOut)
async def update_member(
    user_id: uuid.UUID, body: MemberUpdate, request: Request, caller: OrgAdmin, session: Session
) -> User:
    member = await session.get(User, user_id)
    if member is None or member.organization_id != caller.organization_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Member not found")
    changes = body.model_dump(exclude_unset=True, exclude_none=True)
    demoting = changes.get("role", member.role) != Role.ORG_ADMIN.value
    deactivating = changes.get("is_active") is False
    if member.role == Role.ORG_ADMIN.value and (demoting or deactivating):
        # Never leave an organization without an active admin.
        admins = await session.scalar(
            select(func.count()).where(
                User.organization_id == caller.organization_id,
                User.role == Role.ORG_ADMIN.value,
                User.is_active.is_(True),
            )
        )
        if (admins or 0) <= 1:
            raise HTTPException(
                status.HTTP_409_CONFLICT, "The organization needs at least one active admin"
            )
    for key, value in changes.items():
        setattr(member, key, value)
    if deactivating:
        await revoke_all_for_user(session, member.id)  # signs them out everywhere
    audit.record(
        session,
        action="member.updated",
        organization_id=caller.organization_id,
        actor_id=caller.id,
        request=request,
        target_type="user",
        target_id=member.id,
        details=changes,
    )
    await session.commit()
    await session.refresh(member)
    return member
