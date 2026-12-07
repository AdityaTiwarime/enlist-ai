"""Candidates, pipeline, notes, skills, resumes, dashboard and audit (Parts 4.2-4.3)."""

from tests.conftest import API, add_member, docx_bytes, pdf_bytes, register_org

RESUME = """Priya Sharma - Software Engineer
Skills: Python, FastAPI, PostgreSQL, Docker, React and Git.
Built a RAG chatbot with LangChain. Familiar with Kubernetes.
Excellent communication."""


async def _setup(client):
    admin = await register_org(client)
    recruiter = await add_member(client, admin, "rita@acme.com", "recruiter")
    interviewer = await add_member(client, admin, "ivan@acme.com", "interviewer")
    job = (
        await client.post(
            f"{API}/jobs", headers=recruiter.headers, json={"title": "Backend Engineer"}
        )
    ).json()
    return admin, recruiter, interviewer, job


async def _candidate(client, account, job_id=None, email="priya@mail.com", name="Priya Sharma"):
    response = await client.post(
        f"{API}/candidates",
        headers=account.headers,
        json={
            "full_name": name,
            "email": email,
            "phone": "+91 98765 43210",
            "job_id": job_id,
            "years_experience": 1,
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


async def test_candidate_lifecycle_and_permissions(client):
    _, recruiter, interviewer, job = await _setup(client)
    candidate = await _candidate(client, recruiter, job["id"])
    assert candidate["stage_name"] == "Applied" and candidate["job_title"] == "Backend Engineer"
    assert candidate["email"] == "priya@mail.com"
    duplicate = await client.post(
        f"{API}/candidates",
        headers=recruiter.headers,
        json={"full_name": "P", "email": "PRIYA@mail.com"},
    )
    assert duplicate.status_code == 409
    # Interviewers read but don't change candidates.
    assert (
        await client.get(f"{API}/candidates/{candidate['id']}", headers=interviewer.headers)
    ).status_code == 200
    assert (
        await client.patch(
            f"{API}/candidates/{candidate['id']}",
            headers=interviewer.headers,
            json={"full_name": "X"},
        )
    ).status_code == 403
    assert (
        await client.post(
            f"{API}/candidates",
            headers=interviewer.headers,
            json={"full_name": "X", "email": "x@m.com"},
        )
    ).status_code == 403
    updated = await client.patch(
        f"{API}/candidates/{candidate['id']}",
        headers=recruiter.headers,
        json={"location": "Pune", "status": "hired"},
    )
    assert updated.json()["location"] == "Pune" and updated.json()["status"] == "hired"
    assert (
        await client.delete(f"{API}/candidates/{candidate['id']}", headers=recruiter.headers)
    ).status_code == 204
    assert (
        await client.get(f"{API}/candidates/{candidate['id']}", headers=recruiter.headers)
    ).status_code == 404


async def test_pipeline_moves_are_recorded(client):
    _, recruiter, interviewer, job = await _setup(client)
    candidate = await _candidate(client, recruiter, job["id"])
    stages = {
        s["name"]: s["id"]
        for s in (await client.get(f"{API}/hiring-stages", headers=recruiter.headers)).json()
    }
    url = f"{API}/candidates/{candidate['id']}/stage"
    moved = await client.post(
        url, headers=recruiter.headers, json={"stage_id": stages["Screening"], "note": "Good CV"}
    )
    assert moved.json()["stage_name"] == "Screening"
    assert (
        await client.post(url, headers=recruiter.headers, json={"stage_id": stages["Screening"]})
    ).status_code == 409
    assert (
        await client.post(url, headers=interviewer.headers, json={"stage_id": stages["Assessment"]})
    ).status_code == 403
    detail = (
        await client.get(f"{API}/candidates/{candidate['id']}", headers=recruiter.headers)
    ).json()
    assert [(h["from_stage"], h["to_stage"], h["note"]) for h in detail["history"]] == [
        ("Applied", "Screening", "Good CV"),
        (None, "Applied", "Added"),
    ]
    assert detail["history"][0]["moved_by_email"] == "rita@acme.com"
    counts = {
        s["name"]: s["candidate_count"]
        for s in (await client.get(f"{API}/hiring-stages", headers=recruiter.headers)).json()
    }
    assert counts["Screening"] == 1 and counts["Applied"] == 0


async def test_filters_search_sort_and_pagination(client):
    _, recruiter, _, job = await _setup(client)
    other = (
        await client.post(f"{API}/jobs", headers=recruiter.headers, json={"title": "Data Analyst"})
    ).json()
    await _candidate(client, recruiter, job["id"], "a@m.com", "Zara Khan")
    await _candidate(client, recruiter, job["id"], "b@m.com", "Arjun Rao")
    await _candidate(client, recruiter, other["id"], "c@m.com", "Meera Iyer")
    get = lambda q: client.get(f"{API}/candidates?{q}", headers=recruiter.headers)  # noqa: E731
    assert (await get(f"job_id={job['id']}")).json()["total"] == 2
    assert [c["full_name"] for c in (await get("q=meera")).json()["items"]] == ["Meera Iyer"]
    assert [c["full_name"] for c in (await get("sort=name")).json()["items"]] == [
        "Arjun Rao",
        "Meera Iyer",
        "Zara Khan",
    ]
    page = (await get("sort=name&limit=2&offset=2")).json()
    assert page["total"] == 3 and [c["full_name"] for c in page["items"]] == ["Zara Khan"]
    assert (await get("status=hired")).json()["total"] == 0


async def test_pdf_resume_upload_suggests_unverified_skills(client):
    _, recruiter, interviewer, job = await _setup(client)
    candidate = await _candidate(client, recruiter, job["id"])
    url = f"{API}/candidates/{candidate['id']}/resume"
    uploaded = await client.post(
        url,
        headers=recruiter.headers,
        files={"file": ("priya.pdf", pdf_bytes(RESUME), "application/pdf")},
    )
    assert uploaded.status_code == 201, uploaded.text
    detail = uploaded.json()
    assert (
        detail["resume"]["parse_status"] == "parsed" and detail["resume"]["filename"] == "priya.pdf"
    )
    assert "LangChain" in detail["resume_text_preview"]
    skills = {s["name"]: s for s in detail["skill_details"]}
    assert {
        "Python",
        "FastAPI",
        "PostgreSQL",
        "Docker",
        "React",
        "Git",
        "RAG",
        "LangChain",
        "Kubernetes",
    } <= set(skills)
    assert "Excel" not in skills  # "Excellent" is not Excel
    assert all(
        s["source"] == "resume_extracted" and s["verified"] is False for s in skills.values()
    )
    download = await client.get(url, headers=interviewer.headers)
    assert download.status_code == 200 and download.content.startswith(b"%PDF-")
    assert 'filename="priya.pdf"' in download.headers["content-disposition"]


async def test_recruiters_edit_and_verify_skills(client):
    _, recruiter, interviewer, job = await _setup(client)
    candidate = await _candidate(client, recruiter, job["id"])
    url = f"{API}/candidates/{candidate['id']}"
    await client.post(
        f"{url}/resume",
        headers=recruiter.headers,
        files={"file": ("cv.docx", docx_bytes(RESUME), "application/octet-stream")},
    )
    edited = await client.put(
        f"{url}/skills",
        headers=recruiter.headers,
        json={
            "skills": [
                {"name": "Python", "verified": True},
                {"name": "System Design"},
                {"name": "python"},
            ]
        },
    )
    assert edited.status_code == 200
    assert {(s["name"], s["source"], s["verified"]) for s in edited.json()} == {
        ("Python", "resume_extracted", True),
        ("System Design", "manual", False),
    }
    assert (
        await client.put(f"{url}/skills", headers=interviewer.headers, json={"skills": []})
    ).status_code == 403
    filtered = (
        await client.get(f"{API}/candidates?skill=system design", headers=recruiter.headers)
    ).json()
    assert filtered["total"] == 1


async def test_bad_resume_uploads_are_refused(client, settings):
    _, recruiter, _, job = await _setup(client)
    candidate = await _candidate(client, recruiter, job["id"])
    url = f"{API}/candidates/{candidate['id']}/resume"
    renamed_exe = await client.post(
        url,
        headers=recruiter.headers,
        files={"file": ("cv.pdf", b"MZ\x90\x00 not a pdf", "application/pdf")},
    )
    assert renamed_exe.status_code == 422 and "PDF or Word" in renamed_exe.json()["detail"]
    empty = await client.post(
        url, headers=recruiter.headers, files={"file": ("cv.pdf", b"", "application/pdf")}
    )
    assert empty.status_code == 422
    huge = b"%PDF-" + b"0" * settings.resume_max_bytes
    too_big = await client.post(
        url, headers=recruiter.headers, files={"file": ("big.pdf", huge, "application/pdf")}
    )
    assert too_big.status_code == 413
    broken = await client.post(
        url,
        headers=recruiter.headers,
        files={"file": ("cv.pdf", b"%PDF-1.4 garbage", "application/pdf")},
    )
    assert broken.status_code == 422
    path_trick = await client.post(
        url,
        headers=recruiter.headers,
        files={"file": ("../../etc/passwd.pdf", pdf_bytes("Hi"), "application/pdf")},
    )
    assert path_trick.status_code == 201
    assert "/" not in path_trick.json()["resume"]["filename"]


async def test_notes_dashboard_and_audit(client):
    admin, recruiter, interviewer, job = await _setup(client)
    candidate = await _candidate(client, recruiter, job["id"])
    note = await client.post(
        f"{API}/candidates/{candidate['id']}/notes",
        headers=interviewer.headers,
        json={"body": "Strong on SQL."},
    )
    assert note.status_code == 201 and note.json()["author_email"] == "ivan@acme.com"
    summary = (await client.get(f"{API}/dashboard/summary", headers=interviewer.headers)).json()
    assert (
        summary["open_jobs"] == 1
        and summary["active_candidates"] == 1
        and summary["candidates_added_7d"] == 1
    )
    assert summary["pipeline"][0] == {
        "stage_id": summary["pipeline"][0]["stage_id"],
        "name": "Applied",
        "count": 1,
    }
    assert summary["recent_activity"][0]["candidate_name"] == "Priya Sharma"
    assert (await client.get(f"{API}/audit-logs", headers=recruiter.headers)).status_code == 403
    actions = {
        e["action"]
        for e in (await client.get(f"{API}/audit-logs", headers=admin.headers)).json()["items"]
    }
    assert {
        "organization.registered",
        "member.added",
        "job.created",
        "candidate.created",
        "candidate.note_added",
    } <= actions
