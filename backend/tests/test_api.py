import uuid
from tests.conftest import auth, token
from app.core.db import SessionLocal
from app.models import Enrollment, Profile

A = "/api/v1"


async def make_course(client, admin, slug="content-creation", publish=True, **kw):
    r = await client.post(f"{A}/admin/courses", headers=admin, json={"slug": slug, "title": slug.title(), "price": 1000, **kw})
    assert r.status_code == 201, r.text
    cid = r.json()["id"]
    if publish:
        assert (await client.post(f"{A}/admin/courses/{cid}/publish", headers=admin)).status_code == 200
    return cid


# ---- authentication ----
async def test_health(client):
    assert (await client.get("/health")).json() == {"status": "ok"}


async def test_me_requires_token(client):
    assert (await client.get(f"{A}/me")).status_code == 401


async def test_rejects_bad_signature_expired_and_wrong_audience(client):
    for t in (token(secret="x" * 40), token(exp=-10), token(aud="other")):
        r = await client.get(f"{A}/me", headers={"Authorization": f"Bearer {t}"})
        assert r.status_code == 401


async def test_profile_autoprovisioned_as_student(client):
    r = await client.get(f"{A}/me", headers=auth())
    assert r.status_code == 200 and r.json()["roles"] == ["student"]


async def test_super_admin_email_is_promoted(client, admin):
    assert "super_admin" in (await client.get(f"{A}/me", headers=admin)).json()["roles"]


# ---- authorization ----
async def test_student_cannot_use_admin_api(client):
    h = auth()
    assert (await client.get(f"{A}/admin/stats", headers=h)).status_code == 403
    assert (await client.post(f"{A}/admin/courses", headers=h, json={"slug": "x", "title": "x"})).status_code == 403


async def test_anonymous_cannot_use_admin_api(client):
    assert (await client.get(f"{A}/admin/stats")).status_code == 401


async def test_suspended_user_is_blocked(client, admin):
    h = auth("sus@example.com")
    uid = (await client.get(f"{A}/me", headers=h)).json()["id"]
    assert (await client.post(f"{A}/admin/students/{uid}/suspend", headers=admin)).status_code == 204
    assert (await client.get(f"{A}/me", headers=h)).status_code == 403


# ---- courses ----
async def test_draft_courses_hidden_publish_shows_in_admin_order(client, admin):
    await make_course(client, admin, "digital-marketing", sort_order=1)
    await make_course(client, admin, "content-creation", sort_order=0)
    await make_course(client, admin, "hidden", publish=False)
    items = (await client.get(f"{A}/courses")).json()["items"]
    assert [c["slug"] for c in items] == ["content-creation", "digital-marketing"]
    assert (await client.get(f"{A}/courses/hidden")).status_code == 404


async def test_reorder_changes_public_order(client, admin):
    a = await make_course(client, admin, "a", sort_order=0)
    b = await make_course(client, admin, "b", sort_order=1)
    assert (await client.put(f"{A}/admin/courses/reorder", headers=admin, json={"ids": [b, a]})).status_code == 204
    assert [c["slug"] for c in (await client.get(f"{A}/courses")).json()["items"]] == ["b", "a"]


async def test_filters_search_and_pagination(client, admin):
    await make_course(client, admin, "cheap", price=100, level="beginner")
    await make_course(client, admin, "pricey", price=9000, level="advanced")
    g = lambda q: client.get(f"{A}/courses{q}")
    assert (await g("?level=advanced")).json()["total"] == 1
    assert (await g("?max_price=500")).json()["items"][0]["slug"] == "cheap"
    assert (await g("?q=pric")).json()["total"] == 1
    r = (await g("?page_size=1&page=2&sort=price_desc")).json()
    assert r["total"] == 2 and r["items"][0]["slug"] == "cheap"


async def test_duplicate_slug_conflict_and_validation(client, admin):
    await make_course(client, admin, "dup")
    assert (await client.post(f"{A}/admin/courses", headers=admin, json={"slug": "dup", "title": "t"})).status_code == 409
    assert (await client.post(f"{A}/admin/courses", headers=admin, json={"slug": "Bad Slug", "title": "t"})).status_code == 422
    assert (await client.post(f"{A}/admin/courses", headers=admin, json={"slug": "neg", "title": "t", "price": -1})).status_code == 422


async def test_soft_delete(client, admin):
    cid = await make_course(client, admin, "gone")
    assert (await client.delete(f"{A}/admin/courses/{cid}", headers=admin)).status_code == 204
    assert (await client.get(f"{A}/courses/gone")).status_code == 404


async def test_public_detail_hides_paid_lesson_text(client, admin):
    cid = await make_course(client, admin, "c1")
    m = (await client.post(f"{A}/admin/courses/{cid}/modules", headers=admin, json={"title": "M1"})).json()
    await client.post(f"{A}/admin/modules/{m['id']}/lessons", headers=admin, json={"title": "Free", "description": "open", "is_preview": True})
    await client.post(f"{A}/admin/modules/{m['id']}/lessons", headers=admin, json={"title": "Paid", "description": "secret"})
    mods = (await client.get(f"{A}/courses/c1")).json()["modules"]
    assert [l["description"] for l in mods[0]["lessons"]] == ["open", ""]


# ---- enrollment gating & progress ----
async def enroll(email, cid):
    h = auth(email)
    async with SessionLocal() as db:
        from sqlalchemy import select
        uid = uuid.uuid5(uuid.NAMESPACE_DNS, email)
        db.add(Enrollment(user_id=uid, course_id=uuid.UUID(cid)))
        await db.commit()


async def test_learning_content_requires_enrollment_and_tracks_progress(client, admin):
    cid = await make_course(client, admin, "learn")
    m = (await client.post(f"{A}/admin/courses/{cid}/modules", headers=admin, json={"title": "M"})).json()
    lid = (await client.post(f"{A}/admin/modules/{m['id']}/lessons", headers=admin, json={"title": "L1"})).json()["id"]
    h = auth("buyer@example.com")
    await client.get(f"{A}/me", headers=h)
    assert (await client.get(f"{A}/me/courses/learn/learn", headers=h)).status_code == 403
    assert (await client.put(f"{A}/me/lessons/{lid}/progress", headers=h, json={"position_seconds": 5})).status_code == 403
    await enroll("buyer@example.com", cid)
    assert (await client.get(f"{A}/me/courses/learn/learn", headers=h)).status_code == 200
    r = await client.put(f"{A}/me/lessons/{lid}/progress", headers=h, json={"position_seconds": 42, "completed": True})
    assert r.json() == {"position_seconds": 42, "completed": True}
    mc = (await client.get(f"{A}/me/courses", headers=h)).json()
    assert mc[0]["lessons_total"] == 1 and mc[0]["lessons_completed"] == 1
    other = auth("other@example.com")
    assert (await client.get(f"{A}/me/courses/learn/learn", headers=other)).status_code == 403


# ---- contact / CMS ----
async def test_contact_validation_honeypot_and_storage(client, admin):
    ok = {"name": "A", "email": "a@b.co", "subject": "Hi", "message": "hello there"}
    assert (await client.post(f"{A}/contact", json={**ok, "email": "nope"})).status_code == 422
    assert (await client.post(f"{A}/contact", json={**ok, "website": "spam.com"})).status_code == 201
    assert (await client.post(f"{A}/contact", json=ok)).status_code == 201
    inbox = (await client.get(f"{A}/admin/contact-submissions", headers=admin)).json()
    assert inbox["total"] == 1  # honeypot submission discarded


async def test_testimonials_only_published_are_public(client, admin):
    await client.post(f"{A}/admin/testimonials", headers=admin, json={"name": "P", "feedback": "x", "is_published": True})
    await client.post(f"{A}/admin/testimonials", headers=admin, json={"name": "Q", "feedback": "y"})
    assert [t["name"] for t in (await client.get(f"{A}/testimonials")).json()] == ["P"]


async def test_cms_content_upsert(client, admin):
    r = await client.put(f"{A}/admin/content/hero", headers=admin, json={"content": {"headline": "Hi"}})
    assert r.status_code == 200
    assert (await client.get(f"{A}/content")).json()[0]["content"]["headline"] == "Hi"


async def test_role_change_super_admin_only(client, admin):
    h = auth("adm@example.com")
    uid = (await client.get(f"{A}/me", headers=h)).json()["id"]
    assert (await client.put(f"{A}/admin/students/{uid}/role?role=admin", headers=admin)).status_code == 204
    other = auth("x@example.com")
    xid = (await client.get(f"{A}/me", headers=other)).json()["id"]
    assert (await client.put(f"{A}/admin/students/{xid}/role?role=admin", headers=h)).status_code == 403
