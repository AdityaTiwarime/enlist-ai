"""Job positions (Part 4.1)."""

from tests.conftest import API, add_member, register_org

JOB = {
    "title": "Backend Engineer",
    "description": "Build APIs in Python.",
    "required_skills": ["Python", " python ", "SQL", ""],
    "preferred_skills": ["Docker"],
    "min_experience_years": 0,
    "max_experience_years": 2,
    "location": "Remote, India",
    "employment_type": "full_time",
    "interview_rounds": ["Assessment", "Technical", "Managerial"],
}


async def test_recruiters_create_and_everyone_reads_jobs(client):
    admin = await register_org(client)
    recruiter = await add_member(client, admin, "rita@acme.com", "recruiter")
    interviewer = await add_member(client, admin, "ivan@acme.com", "interviewer")
    created = await client.post(f"{API}/jobs", headers=recruiter.headers, json=JOB)
    assert created.status_code == 201, created.text
    job = created.json()
    assert job["required_skills"] == ["Python", "SQL"]  # trimmed, de-duplicated
    assert job["status"] == "open" and job["candidate_count"] == 0
    assert (
        await client.post(f"{API}/jobs", headers=interviewer.headers, json=JOB)
    ).status_code == 403
    listed = (await client.get(f"{API}/jobs", headers=interviewer.headers)).json()
    assert listed["total"] == 1 and listed["items"][0]["title"] == "Backend Engineer"


async def test_job_validation_update_search_and_archive(client):
    admin = await register_org(client)
    bad = await client.post(
        f"{API}/jobs",
        headers=admin.headers,
        json=JOB | {"min_experience_years": 5, "max_experience_years": 1},
    )
    assert bad.status_code == 422
    job = (await client.post(f"{API}/jobs", headers=admin.headers, json=JOB)).json()
    await client.post(
        f"{API}/jobs", headers=admin.headers, json={"title": "Data Analyst", "status": "draft"}
    )
    url = f"{API}/jobs/{job['id']}"
    updated = await client.patch(
        url, headers=admin.headers, json={"status": "closed", "location": None}
    )
    assert updated.json()["status"] == "closed" and updated.json()["location"] is None
    conflicting = await client.patch(url, headers=admin.headers, json={"min_experience_years": 9})
    assert conflicting.status_code == 422
    assert (await client.get(f"{API}/jobs?q=analyst", headers=admin.headers)).json()["total"] == 1
    assert (await client.get(f"{API}/jobs?status=draft", headers=admin.headers)).json()[
        "total"
    ] == 1
    assert (await client.delete(url, headers=admin.headers)).status_code == 204
    assert (await client.get(url, headers=admin.headers)).status_code == 404
    assert (await client.get(f"{API}/jobs", headers=admin.headers)).json()["total"] == 1
