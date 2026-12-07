"""Roles inside an organization (Part 3 of the specification).

Candidates are not users: they join interviews by invitation link (Phase 2), so they
never need an account unless an organization requires one.
"""

from enum import StrEnum


class Role(StrEnum):
    ORG_ADMIN = "org_admin"  # organization, members, policies, audit log
    RECRUITER = "recruiter"  # jobs, candidates, pipeline, scheduling
    INTERVIEWER = "interviewer"  # conducts and evaluates interviews; reads candidates


ALL_ROLES = (Role.ORG_ADMIN, Role.RECRUITER, Role.INTERVIEWER)
# Who can create and change jobs, candidates and pipeline stages.
HIRING_EDITORS = (Role.ORG_ADMIN, Role.RECRUITER)
