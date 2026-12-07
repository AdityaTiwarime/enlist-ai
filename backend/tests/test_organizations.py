"""Members, roles and tenant isolation."""

from tests.conftest import API, PASSWORD, add_member, register_org


async def test_admin_manages_members_and_roles(client):
    admin = await register_org(client)
    recruiter = await add_member(client, admin, "rita@acme.com", "recruiter")
    interviewer = await add_member(client, admin, "ivan@acme.com", "interviewer")
    members = (await client.get(f"{API}/organizations/members", headers=recruiter.headers)).json()
    assert {m["email"]: m["role"] for m in members} == {
        "admin@acme.com": "org_admin",
        "rita@acme.com": "recruiter",
        "ivan@acme.com": "interviewer",
    }
    # Only admins add or change members.
    denied = await client.post(
        f"{API}/organizations/members",
        headers=recruiter.headers,
        json={"email": "x@acme.com", "full_name": "X", "password": PASSWORD, "role": "org_admin"},
    )
    assert denied.status_code == 403
    assert (
        await client.patch(
            f"{API}/organizations/current", headers=interviewer.headers, json={"name": "Hacked"}
        )
    ).status_code == 403
    renamed = await client.patch(
        f"{API}/organizations/current", headers=admin.headers, json={"name": "Acme Hiring"}
    )
    assert renamed.json()["name"] == "Acme Hiring"


async def test_deactivating_a_member_signs_them_out(client):
    admin = await register_org(client)
    await add_member(client, admin, "rita@acme.com", "recruiter")
    members = (await client.get(f"{API}/organizations/members", headers=admin.headers)).json()
    rita = next(m for m in members if m["email"] == "rita@acme.com")
    # Rita's browser has a refresh cookie from add_member's login.
    off = await client.patch(
        f"{API}/organizations/members/{rita['id']}",
        headers=admin.headers,
        json={"is_active": False},
    )
    assert off.json()["is_active"] is False
    assert (await client.post(f"{API}/auth/refresh")).status_code == 401
    login = await client.post(
        f"{API}/auth/login", json={"email": "rita@acme.com", "password": PASSWORD}
    )
    assert login.status_code == 401


async def test_last_admin_cannot_be_removed(client):
    admin = await register_org(client)
    me = (await client.get(f"{API}/auth/me", headers=admin.headers)).json()["user"]
    demote = await client.patch(
        f"{API}/organizations/members/{me['id']}", headers=admin.headers, json={"role": "recruiter"}
    )
    assert demote.status_code == 409


async def test_organizations_are_isolated(client):
    acme = await register_org(client)
    globex = await register_org(client, "Globex", "admin@globex.com")
    job = (
        await client.post(f"{API}/jobs", headers=acme.headers, json={"title": "Backend Engineer"})
    ).json()
    candidate = (
        await client.post(
            f"{API}/candidates",
            headers=acme.headers,
            json={"full_name": "Carol", "email": "carol@mail.com", "job_id": job["id"]},
        )
    ).json()
    for path in (f"/jobs/{job['id']}", f"/candidates/{candidate['id']}"):
        assert (await client.get(f"{API}{path}", headers=globex.headers)).status_code == 404
        assert (
            await client.patch(
                f"{API}{path}", headers=globex.headers, json={"full_name": "xx", "title": "xx"}
            )
        ).status_code == 404
    assert (await client.get(f"{API}/candidates", headers=globex.headers)).json()["total"] == 0
    assert (await client.get(f"{API}/jobs", headers=globex.headers)).json()["total"] == 0
    members = (await client.get(f"{API}/organizations/members", headers=globex.headers)).json()
    assert [m["email"] for m in members] == ["admin@globex.com"]
    # Globex can't attach its candidate to Acme's job.
    foreign = await client.post(
        f"{API}/candidates",
        headers=globex.headers,
        json={"full_name": "Dan", "email": "dan@mail.com", "job_id": job["id"]},
    )
    assert foreign.status_code == 422
    # Same candidate email can exist in two organizations.
    assert (
        await client.post(
            f"{API}/candidates",
            headers=globex.headers,
            json={"full_name": "Carol", "email": "carol@mail.com"},
        )
    ).status_code == 201
