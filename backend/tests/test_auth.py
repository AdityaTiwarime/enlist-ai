"""Sign-up, login, refresh rotation with reuse detection, logout, rate limits."""

import pytest
from redis.asyncio import Redis

from app.main import create_app
from tests.conftest import API, PASSWORD, TEST_REDIS_URL, client_for, make_settings, register_org


async def test_register_creates_organization_admin_and_default_pipeline(client):
    admin = await register_org(client)
    me = (await client.get(f"{API}/auth/me", headers=admin.headers)).json()
    assert me["user"]["role"] == "org_admin" and me["organization"]["slug"] == "acme-corp"
    stages = (await client.get(f"{API}/hiring-stages", headers=admin.headers)).json()
    assert [s["name"] for s in stages] == [
        "Applied",
        "Screening",
        "Assessment",
        "Technical Interview",
        "Managerial Interview",
        "Final Decision",
    ]
    assert stages[-1]["is_terminal"] is True


@pytest.mark.parametrize(
    "password, message",
    [("short", "at least 12"), ("asha.admin.12345", "email address")],
)
async def test_weak_passwords_are_refused(client, password, message):
    response = await client.post(
        f"{API}/auth/register",
        json={
            "organization_name": "Acme",
            "full_name": "Asha",
            "email": "asha.admin@acme.com",
            "password": password,
        },
    )
    assert response.status_code == 422 and message in response.text


async def test_duplicate_email_and_generic_login_errors(client):
    await register_org(client)
    again = await client.post(
        f"{API}/auth/register",
        json={
            "organization_name": "Other",
            "full_name": "X",
            "email": "ADMIN@acme.com",
            "password": PASSWORD,
        },
    )
    assert again.status_code == 409
    wrong = await client.post(
        f"{API}/auth/login", json={"email": "admin@acme.com", "password": "nope"}
    )
    unknown = await client.post(
        f"{API}/auth/login", json={"email": "who@acme.com", "password": "nope"}
    )
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json() == {"detail": "Invalid email or password"}


async def test_refresh_rotates_and_reuse_kills_the_session(client):
    await register_org(client)
    first_cookie = client.cookies.get("enlist_refresh")
    refreshed = await client.post(f"{API}/auth/refresh")
    assert refreshed.status_code == 200 and refreshed.json()["access_token"]
    assert client.cookies.get("enlist_refresh") != first_cookie
    # Replaying the old (rotated) token revokes the whole session family.
    client.cookies.set("enlist_refresh", first_cookie, path="/api/v1/auth")
    assert (await client.post(f"{API}/auth/refresh")).status_code == 401
    assert (await client.post(f"{API}/auth/refresh")).status_code == 401


async def test_logout_ends_the_session(client):
    await register_org(client)
    assert (await client.post(f"{API}/auth/logout")).status_code == 204
    assert (await client.post(f"{API}/auth/refresh")).status_code == 401


async def test_tokens_are_required_and_checked(client):
    assert (await client.get(f"{API}/auth/me")).status_code == 401
    bad = await client.get(f"{API}/auth/me", headers={"Authorization": "Bearer not-a-jwt"})
    assert bad.status_code == 401


async def test_failed_logins_are_rate_limited_per_account(tmp_path):
    redis = Redis.from_url(TEST_REDIS_URL)
    await redis.flushdb()
    await redis.aclose()
    app = create_app(
        make_settings(
            rate_limit_enabled=True, login_rate_limit_per_account=3, storage_dir=str(tmp_path)
        )
    )
    async for client in client_for(app):
        await register_org(client)
        body = {"email": "admin@acme.com", "password": "wrong-password"}
        for _ in range(3):
            assert (await client.post(f"{API}/auth/login", json=body)).status_code == 401
        locked = await client.post(f"{API}/auth/login", json=body | {"password": PASSWORD})
        assert locked.status_code == 429 and "Retry-After" in locked.headers


async def test_health_and_security_headers(client):
    ready = await client.get(f"{API}/health/ready")
    assert ready.status_code == 200 and ready.json()["checks"]["database"] == "ok"
    assert ready.headers["cache-control"] == "no-store"
    assert ready.headers["x-content-type-options"] == "nosniff"
    assert ready.headers["x-request-id"]
