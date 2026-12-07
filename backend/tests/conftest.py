"""Tests run against real PostgreSQL and Redis (ENLIST_TEST_DATABASE_URL, ENLIST_TEST_REDIS_URL).

Migrations are applied once per session; tables are truncated after each test.
"""

import io
import os
import subprocess
import sys
from collections.abc import AsyncIterator
from dataclasses import dataclass
from pathlib import Path

import httpx
import pytest
from fastapi import FastAPI
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

from app.core.config import Settings
from app.main import create_app

TEST_DATABASE_URL = os.environ.get(
    "ENLIST_TEST_DATABASE_URL", "postgresql+asyncpg://enlist:enlist@localhost:5432/enlist_test"
)
TEST_REDIS_URL = os.environ.get("ENLIST_TEST_REDIS_URL", "redis://localhost:6379/14")
API = "/api/v1"
PASSWORD = "Correct-Horse-Battery-9"
BACKEND = Path(__file__).resolve().parents[1]
TABLES = [
    "candidate_notes",
    "candidate_stage_history",
    "candidate_skills",
    "candidate_resumes",
    "candidates",
    "hiring_stages",
    "jobs",
    "audit_logs",
    "refresh_tokens",
    "users",
    "organizations",
]


def make_settings(**overrides: object) -> Settings:
    values: dict[str, object] = {
        "environment": "test",
        "database_url": TEST_DATABASE_URL,
        "redis_url": TEST_REDIS_URL,
        "rate_limit_enabled": False,
        "log_json": False,
        "log_level": "WARNING",
    }
    values.update(overrides)
    return Settings(**values)


def run_alembic(*args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, "-m", "alembic", *args],
        cwd=BACKEND,
        env={**os.environ, "ENLIST_DATABASE_URL": TEST_DATABASE_URL},
        capture_output=True,
        text=True,
    )


@pytest.fixture(scope="session", autouse=True)
def migrated_database() -> None:
    result = run_alembic("upgrade", "head")
    assert result.returncode == 0, f"migrations failed:\n{result.stderr}"


@pytest.fixture(autouse=True)
async def clean_tables() -> AsyncIterator[None]:
    yield
    engine = create_async_engine(TEST_DATABASE_URL)
    try:
        async with engine.begin() as conn:
            if await conn.scalar(text("SELECT to_regclass('organizations') IS NOT NULL")):
                await conn.execute(text(f"TRUNCATE {', '.join(TABLES)} RESTART IDENTITY CASCADE"))
    finally:
        await engine.dispose()


@pytest.fixture
def settings(tmp_path: Path) -> Settings:
    return make_settings(storage_dir=str(tmp_path / "uploads"))


async def client_for(app: FastAPI) -> AsyncIterator[httpx.AsyncClient]:
    async with app.router.lifespan_context(app):
        transport = httpx.ASGITransport(app=app, raise_app_exceptions=False)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            yield client


@pytest.fixture
async def client(settings: Settings) -> AsyncIterator[httpx.AsyncClient]:
    async for c in client_for(create_app(settings)):
        yield c


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


@dataclass
class Account:
    token: str
    email: str

    @property
    def headers(self) -> dict[str, str]:
        return bearer(self.token)


async def register_org(
    client: httpx.AsyncClient, name: str = "Acme Corp", email: str = "admin@acme.com"
) -> Account:
    response = await client.post(
        f"{API}/auth/register",
        json={
            "organization_name": name,
            "full_name": "Asha Admin",
            "email": email,
            "password": PASSWORD,
        },
    )
    assert response.status_code == 201, response.text
    return Account(response.json()["access_token"], email)


async def add_member(client: httpx.AsyncClient, admin: Account, email: str, role: str) -> Account:
    response = await client.post(
        f"{API}/organizations/members",
        headers=admin.headers,
        json={
            "email": email,
            "full_name": email.split("@")[0].title(),
            "password": PASSWORD,
            "role": role,
        },
    )
    assert response.status_code == 201, response.text
    login = await client.post(f"{API}/auth/login", json={"email": email, "password": PASSWORD})
    assert login.status_code == 200, login.text
    return Account(login.json()["access_token"], email)


def pdf_bytes(text: str) -> bytes:
    """A real PDF with a text layer."""
    from reportlab.pdfgen import canvas

    buffer = io.BytesIO()
    pdf = canvas.Canvas(buffer)
    y = 800
    for line in text.splitlines():
        pdf.drawString(40, y, line)
        y -= 16
    pdf.save()
    return buffer.getvalue()


def docx_bytes(text: str) -> bytes:
    from docx import Document

    buffer = io.BytesIO()
    doc = Document()
    for line in text.splitlines():
        doc.add_paragraph(line)
    doc.save(buffer)
    return buffer.getvalue()
