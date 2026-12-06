
import uuid

from tests.conftest import auth, token
from app.core.db import SessionLocal
from app.models import Enrollment

A = "/api/v1"


async def make_course(client, admin, slug="content-creation", publish=True, **kw):
    r = await client.post(
        f"{A}/admin/courses",
        headers=admin,
        json={
            "slug": slug,
            "title": slug.title(),
            "price": 1000,
            **kw,
        },
    )
    assert r.status_code == 201, r.text

    cid = r.json()["id"]

    if publish:
        response = await client.post(
            f"{A}/admin/courses/{cid}/publish",
            headers=admin,
        )
        assert response.status_code == 200, response.text

    return cid


# ---- authentication ----

async def test_health(client):
    assert (await client.get("/health")).json() == {"status": "ok"}


async def test_me_requires_token(client):
    assert (await client.get(f"{A}/me")).status_code == 401


async def test_rejects_bad_signature_expired_and_wrong_audience(client):
    for t in (
        token(secret="x" * 40),
        token(exp=-10),
        token(aud="other"),
    ):
        r = await client.get(
            f"{A}/me",
            headers={"Authorization": f"Bearer {t}"},
        )
        assert r.status_code == 401


async def test_profile_autoprovisioned_as_student(client):
    r = await client.get(f"{A}/me", headers=auth())
    assert r.status_code == 200
    assert r.json()["roles"] == ["student"]


async def test_super_admin_email_is_promoted(client, admin):
    r = await client.get(f"{A}/me", headers=admin)
    assert "super_admin" in r.json()["roles"]


# ---- authorization ----

async def test_student_cannot_use_admin_api(client):
    h = auth()

    assert (
        await client.get(f"{A}/admin/stats", headers=h)
    ).status_code == 403

    assert (
        await client.post(
            f"{A}/admin/courses",
            headers=h,
            json={"slug": "x", "title": "x"},
        )
    ).status_code == 403


async def test_anonymous_cannot_use_admin_api(client):
    assert (await client.get(f"{A}/admin/stats")).status_code == 401


async def test_suspended_user_is_blocked(client, admin):
    h = auth("sus@example.com")
    uid = (await client.get(f"{A}/me", headers=h)).json()["id"]

    response = await client.post(
        f"{A}/admin/students/{uid}/suspend",
        headers=admin,
    )
    assert response.status_code == 204

    assert (await client.get(f"{A}/me", headers=h)).status_code == 403


# ---- courses ----

async def test_draft_courses_hidden_publish_shows_in_admin_order(
    client,
    admin,
):
    await make_course(client, admin, "digital-marketing", sort_order=1)
    await make_course(client, admin, "content-creation", sort_order=0)
    await make_course(client, admin, "hidden", publish=False)

    items = (await client.get(f"{A}/courses")).json()["items"]

    assert [c["slug"] for c in items] == [
        "content-creation",
        "digital-marketing",
    ]

    assert (await client.get(f"{A}/courses/hidden")).status_code == 404


async def test_public_api_never_exposes_draft_courses(client, admin):
    await make_course(client, admin, "published-course")
    await make_course(
        client,
        admin,
        "draft-course",
        publish=False,
    )

    # Supplying status=draft must not expose draft courses.
    response = await client.get(f"{A}/courses?status=draft")

    assert response.status_code == 200

    items = response.json()["items"]
    slugs = [course["slug"] for course in items]

    assert "published-course" in slugs
    assert "draft-course" not in slugs


async def test_reorder_changes_public_order(client, admin):
    a = await make_course(client, admin, "a", sort_order=0)
    b = await make_course(client, admin, "b", sort_order=1)

    response = await client.put(
        f"{A}/admin/courses/reorder",
        headers=admin,
        json={"ids": [b, a]},
    )
    assert response.status_code == 204

    items = (await client.get(f"{A}/courses")).json()["items"]
    assert [c["slug"] for c in items] == ["b", "a"]


async def test_filters_search_and_pagination(client, admin):
    await make_course(
        client,
        admin,
        "cheap",
        price=100,
        level="beginner",
    )
    await make_course(
        client,
        admin,
        "pricey",
        price=9000,
        level="advanced",
    )

    async def get_courses(query):
        return await client.get(f"{A}/courses{query}")

    assert (
        await get_courses("?level=advanced")
    ).json()["total"] == 1

    assert (
        await get_courses("?max_price=500")
    ).json()["items"][0]["slug"] == "cheap"

    assert (
        await get_courses("?q=pric")
    ).json()["total"] == 1

    response = await get_courses(
        "?page_size=1&page=2&sort=price_desc"
    )
    result = response.json()

    assert result["total"] == 2
    assert result["items"][0]["slug"] == "cheap"


async def test_duplicate_slug_conflict_and_validation(client, admin):
    await make_course(client, admin, "dup")

    duplicate = await client.post(
        f"{A}/admin/courses",
        headers=admin,
        json={"slug": "dup", "title": "t"},
    )
    assert duplicate.status_code == 409

    invalid_slug = await client.post(
        f"{A}/admin/courses",
        headers=admin,
        json={"slug": "Bad Slug", "title": "t"},
    )
    assert invalid_slug.status_code == 422

    negative_price = await client.post(
        f"{A}/admin/courses",
        headers=admin,
        json={"slug": "neg", "title": "t", "price": -1},
    )
    assert negative_price.status_code == 422


async def test_soft_delete(client, admin):
    cid = await make_course(client, admin, "gone")

    response = await client.delete(
        f"{A}/admin/courses/{cid}",
        headers=admin,
    )

    assert response.status_code == 204

    # Deleted courses should no longer be publicly accessible.
    public_response = await client.get(f"{A}/courses/gone")
    assert public_response.status_code == 404

async def test_public_detail_hides_paid_lesson_text(client, admin):
    cid = await make_course(client, admin, "c1")

    module_response = await client.post(
        f"{A}/admin/courses/{cid}/modules",
        headers=admin,
        json={"title": "M1"},
    )
    assert module_response.status_code == 201

    module_id = module_response.json()["id"]

    free_response = await client.post(
        f"{A}/admin/modules/{module_id}/lessons",
        headers=admin,
        json={
            "title": "Free",
            "description": "open",
            "is_preview": True,
        },
    )
    assert free_response.status_code == 201

    paid_response = await client.post(
        f"{A}/admin/modules/{module_id}/lessons",
        headers=admin,
        json={
            "title": "Paid",
            "description": "secret",
        },
    )
    assert paid_response.status_code == 201

    response = await client.get(f"{A}/courses/c1")
    assert response.status_code == 200

    modules = response.json()["modules"]

    assert [
        lesson["description"]
        for lesson in modules[0]["lessons"]
    ] == ["open", ""]


# ---- enrollment gating & progress ----

async def enroll(email, cid):
    async with SessionLocal() as db:
        uid = uuid.uuid5(uuid.NAMESPACE_DNS, email)

        db.add(
            Enrollment(
                user_id=uid,
                course_id=uuid.UUID(cid),
            )
        )

        await db.commit()


async def test_learning_content_requires_enrollment_and_tracks_progress(
    client,
    admin,
):
    cid = await make_course(client, admin, "learn")

    module = (
        await client.post(
            f"{A}/admin/courses/{cid}/modules",
            headers=admin,
            json={"title": "M"},
        )
    ).json()

    lesson_id = (
        await client.post(
            f"{A}/admin/modules/{module['id']}/lessons",
            headers=admin,
            json={"title": "L1"},
        )
    ).json()["id"]

    h = auth("buyer@example.com")
    await client.get(f"{A}/me", headers=h)

    assert (
        await client.get(
            f"{A}/me/courses/learn/learn",
            headers=h,
        )
    ).status_code == 403

    assert (
        await client.put(
            f"{A}/me/lessons/{lesson_id}/progress",
            headers=h,
            json={"position_seconds": 5},
        )
    ).status_code == 403

    await enroll("buyer@example.com", cid)

    assert (
        await client.get(
            f"{A}/me/courses/learn/learn",
            headers=h,
        )
    ).status_code == 200

    progress = await client.put(
        f"{A}/me/lessons/{lesson_id}/progress",
        headers=h,
        json={
            "position_seconds": 42,
            "completed": True,
        },
    )

    assert progress.json() == {
        "position_seconds": 42,
        "completed": True,
    }

    my_courses = (
        await client.get(f"{A}/me/courses", headers=h)
    ).json()

    assert my_courses[0]["lessons_total"] == 1
    assert my_courses[0]["lessons_completed"] == 1

    other = auth("other@example.com")

    assert (
        await client.get(
            f"{A}/me/courses/learn/learn",
            headers=other,
        )
    ).status_code == 403


# ---- contact / CMS ----

async def test_contact_validation_honeypot_and_storage(client, admin):
    ok = {
        "name": "A",
        "email": "a@b.co",
        "subject": "Hi",
        "message": "hello there",
    }

    invalid = await client.post(
        f"{A}/contact",
        json={**ok, "email": "nope"},
    )
    assert invalid.status_code == 422

    honeypot = await client.post(
        f"{A}/contact",
        json={**ok, "website": "spam.com"},
    )
    assert honeypot.status_code == 201

    normal = await client.post(f"{A}/contact", json=ok)
    assert normal.status_code == 201

    inbox = (
        await client.get(
            f"{A}/admin/contact-submissions",
            headers=admin,
        )
    ).json()

    assert inbox["total"] == 1


async def test_testimonials_only_published_are_public(client, admin):
    await client.post(
        f"{A}/admin/testimonials",
        headers=admin,
        json={
            "name": "P",
            "feedback": "x",
            "is_published": True,
        },
    )

    await client.post(
        f"{A}/admin/testimonials",
        headers=admin,
        json={
            "name": "Q",
            "feedback": "y",
        },
    )

    response = await client.get(f"{A}/testimonials")

    assert [t["name"] for t in response.json()] == ["P"]


async def test_cms_content_upsert(client, admin):
    response = await client.put(
        f"{A}/admin/content/hero",
        headers=admin,
        json={"content": {"headline": "Hi"}},
    )

    assert response.status_code == 200

    content = await client.get(f"{A}/content")

    assert content.json()[0]["content"]["headline"] == "Hi"


async def test_role_change_super_admin_only(client, admin):
    h = auth("adm@example.com")
    uid = (await client.get(f"{A}/me", headers=h)).json()["id"]

    response = await client.put(
        f"{A}/admin/students/{uid}/role?role=admin",
        headers=admin,
    )
    assert response.status_code == 204

    other = auth("x@example.com")
    xid = (await client.get(f"{A}/me", headers=other)).json()["id"]

    denied = await client.put(
        f"{A}/admin/students/{xid}/role?role=admin",
        headers=h,
    )
    assert denied.status_code == 403
