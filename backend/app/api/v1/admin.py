import uuid
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import selectinload
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from app.api.v1.public import card, detail
from app.core.db import get_db, utcnow
from app.core.deps import require_admin
from app.models import (FAQ, Category, ContactSubmission, Course, CourseStatus, Enrollment, HomepageSection,
                        Lesson, Module, Payment, PaymentStatus, Profile, Role, Testimonial, UserRole)
from app.schemas import (CategoryIn, CategoryOut, CourseCard, CourseDetail, CourseIn, CourseUpdate, FAQIn, FAQOut,
                         LessonIn, ModuleIn, Page, ReorderIn, SectionIn, SectionOut, TestimonialIn, TestimonialOut)
from app.services.audit import audit

router = APIRouter(prefix="/admin", tags=["admin"])
Admin = Depends(require_admin)


async def _course(db: AsyncSession, course_id: uuid.UUID) -> Course:
    c = (await db.execute(select(Course).where(Course.id == course_id, Course.deleted_at.is_(None))
                          .options(selectinload(Course.modules).selectinload(Module.lessons)))).unique().scalar_one_or_none()
    if not c:
        raise HTTPException(404, "Course not found")
    return c


@router.get("/stats")
async def stats(_: Profile = Admin, db: AsyncSession = Depends(get_db)):
    revenue = await db.scalar(select(func.coalesce(func.sum(Payment.amount), 0)).where(Payment.status == PaymentStatus.paid))
    return {
        "students": await db.scalar(select(func.count()).select_from(Profile)),
        "courses": await db.scalar(select(func.count()).select_from(Course).where(Course.deleted_at.is_(None))),
        "enrollments": await db.scalar(select(func.count()).select_from(Enrollment)),
        "revenue": float(revenue or 0),
        "unread_messages": await db.scalar(select(func.count()).select_from(ContactSubmission).where(ContactSubmission.is_read.is_(False))),
    }


# ---------- courses ----------
@router.get("/courses", response_model=Page[CourseCard])
async def list_courses(page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=100),
                       _: Profile = Admin, db: AsyncSession = Depends(get_db)):
    base = select(Course).where(Course.deleted_at.is_(None))
    total = await db.scalar(select(func.count()).select_from(base.subquery()))
    rows = (await db.execute(base.options(selectinload(Course.modules)).order_by(Course.sort_order, Course.created_at)
                             .offset((page - 1) * page_size).limit(page_size))).unique().scalars().all()
    return Page(items=[card(c) for c in rows], total=total or 0, page=page, page_size=page_size)


@router.get("/courses/{course_id}", response_model=CourseDetail)
async def get_course(course_id: uuid.UUID, _: Profile = Admin, db: AsyncSession = Depends(get_db)):
    c = await _course(db, course_id)
    out = detail(c)
    for m_out, m in zip(out.modules, c.modules):  # admins see lesson text of every lesson
        for l_out, l in zip(m_out.lessons, m.lessons):
            l_out.description = l.description
    return out


@router.post("/courses", response_model=CourseCard, status_code=201)
async def create_course(body: CourseIn, user: Profile = Admin, db: AsyncSession = Depends(get_db)):
    c = Course(**body.model_dump(), status=CourseStatus.draft)
    db.add(c)
    try:
        await db.flush()
    except IntegrityError:
        raise HTTPException(409, "A course with this slug already exists")
    await audit(db, user.id, "create", "course", str(c.id), slug=c.slug)
    await db.refresh(c, ["modules"])
    return card(c)


@router.patch("/courses/{course_id}", response_model=CourseCard)
async def update_course(course_id: uuid.UUID, body: CourseUpdate, user: Profile = Admin, db: AsyncSession = Depends(get_db)):
    c = await _course(db, course_id)
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(c, k, v)
    try:
        await db.flush()
    except IntegrityError:
        raise HTTPException(409, "A course with this slug already exists")
    await audit(db, user.id, "update", "course", str(c.id))
    return card(c)


@router.post("/courses/{course_id}/publish", response_model=CourseCard)
async def publish(course_id: uuid.UUID, user: Profile = Admin, db: AsyncSession = Depends(get_db)):
    c = await _course(db, course_id)
    c.status = CourseStatus.published
    await audit(db, user.id, "publish", "course", str(c.id))
    return card(c)


@router.post("/courses/{course_id}/unpublish", response_model=CourseCard)
async def unpublish(course_id: uuid.UUID, user: Profile = Admin, db: AsyncSession = Depends(get_db)):
    c = await _course(db, course_id)
    c.status = CourseStatus.draft
    await audit(db, user.id, "unpublish", "course", str(c.id))
    return card(c)


@router.delete("/courses/{course_id}", status_code=204)
async def delete_course(course_id: uuid.UUID, user: Profile = Admin, db: AsyncSession = Depends(get_db)):
    c = await _course(db, course_id)
    c.deleted_at = utcnow()  # soft delete keeps enrollments/payments intact
    c.status = CourseStatus.draft
    await audit(db, user.id, "delete", "course", str(c.id))


@router.put("/courses/reorder", status_code=204)
async def reorder_courses(body: ReorderIn, user: Profile = Admin, db: AsyncSession = Depends(get_db)):
    for i, cid in enumerate(body.ids):
        c = await db.get(Course, cid)
        if c:
            c.sort_order = i
    await audit(db, user.id, "reorder", "course")


# ---------- curriculum ----------
@router.post("/courses/{course_id}/modules", status_code=201)
async def add_module(course_id: uuid.UUID, body: ModuleIn, user: Profile = Admin, db: AsyncSession = Depends(get_db)):
    c = await _course(db, course_id)
    m = Module(course_id=c.id, title=body.title, sort_order=len(c.modules))
    db.add(m)
    await db.flush()
    return {"id": m.id, "title": m.title, "sort_order": m.sort_order}


@router.patch("/modules/{module_id}")
async def edit_module(module_id: uuid.UUID, body: ModuleIn, _: Profile = Admin, db: AsyncSession = Depends(get_db)):
    m = await db.get(Module, module_id)
    if not m:
        raise HTTPException(404, "Module not found")
    m.title = body.title
    return {"id": m.id, "title": m.title}


@router.delete("/modules/{module_id}", status_code=204)
async def delete_module(module_id: uuid.UUID, _: Profile = Admin, db: AsyncSession = Depends(get_db)):
    m = await db.get(Module, module_id)
    if not m:
        raise HTTPException(404, "Module not found")
    await db.delete(m)


@router.put("/courses/{course_id}/modules/reorder", status_code=204)
async def reorder_modules(course_id: uuid.UUID, body: ReorderIn, _: Profile = Admin, db: AsyncSession = Depends(get_db)):
    for i, mid in enumerate(body.ids):
        m = await db.get(Module, mid)
        if m and m.course_id == course_id:
            m.sort_order = i


@router.post("/modules/{module_id}/lessons", status_code=201)
async def add_lesson(module_id: uuid.UUID, body: LessonIn, _: Profile = Admin, db: AsyncSession = Depends(get_db)):
    m = (await db.execute(select(Module).where(Module.id == module_id).options(selectinload(Module.lessons)))).scalar_one_or_none()
    if not m:
        raise HTTPException(404, "Module not found")
    l = Lesson(module_id=m.id, sort_order=len(m.lessons), **body.model_dump())
    db.add(l)
    await db.flush()
    return {"id": l.id, "title": l.title, "sort_order": l.sort_order}


@router.patch("/lessons/{lesson_id}")
async def edit_lesson(lesson_id: uuid.UUID, body: LessonIn, _: Profile = Admin, db: AsyncSession = Depends(get_db)):
    l = await db.get(Lesson, lesson_id)
    if not l:
        raise HTTPException(404, "Lesson not found")
    for k, v in body.model_dump().items():
        setattr(l, k, v)
    return {"id": l.id, "title": l.title}


@router.delete("/lessons/{lesson_id}", status_code=204)
async def delete_lesson(lesson_id: uuid.UUID, _: Profile = Admin, db: AsyncSession = Depends(get_db)):
    l = await db.get(Lesson, lesson_id)
    if not l:
        raise HTTPException(404, "Lesson not found")
    await db.delete(l)


@router.put("/modules/{module_id}/lessons/reorder", status_code=204)
async def reorder_lessons(module_id: uuid.UUID, body: ReorderIn, _: Profile = Admin, db: AsyncSession = Depends(get_db)):
    for i, lid in enumerate(body.ids):
        l = await db.get(Lesson, lid)
        if l and l.module_id == module_id:
            l.sort_order = i


# ---------- simple content resources ----------
def crud(prefix: str, Model, In, Out, order, entity: str):
    @router.get(f"/{prefix}", response_model=list[Out], name=f"list_{prefix}")
    async def _list(_: Profile = Admin, db: AsyncSession = Depends(get_db)):
        return (await db.scalars(select(Model).order_by(*order))).all()

    @router.post(f"/{prefix}", response_model=Out, status_code=201, name=f"create_{prefix}")
    async def _create(body: In, user: Profile = Admin, db: AsyncSession = Depends(get_db)):
        row = Model(**body.model_dump())
        db.add(row)
        try:
            await db.flush()
        except IntegrityError:
            raise HTTPException(409, "Already exists")
        await audit(db, user.id, "create", entity)
        return row

    @router.put(f"/{prefix}/{{item_id}}", response_model=Out, name=f"update_{prefix}")
    async def _update(item_id: uuid.UUID, body: In, user: Profile = Admin, db: AsyncSession = Depends(get_db)):
        row = await db.get(Model, item_id)
        if not row:
            raise HTTPException(404, "Not found")
        for k, v in body.model_dump().items():
            setattr(row, k, v)
        await audit(db, user.id, "update", entity, str(item_id))
        return row

    @router.delete(f"/{prefix}/{{item_id}}", status_code=204, name=f"delete_{prefix}")
    async def _delete(item_id: uuid.UUID, user: Profile = Admin, db: AsyncSession = Depends(get_db)):
        row = await db.get(Model, item_id)
        if not row:
            raise HTTPException(404, "Not found")
        await db.delete(row)
        await audit(db, user.id, "delete", entity, str(item_id))


crud("categories", Category, CategoryIn, CategoryOut, (Category.sort_order,), "category")
crud("testimonials", Testimonial, TestimonialIn, TestimonialOut, (Testimonial.sort_order,), "testimonial")
crud("faqs", FAQ, FAQIn, FAQOut, (FAQ.sort_order,), "faq")


@router.put("/content/{key}", response_model=SectionOut)
async def upsert_section(key: str, body: SectionIn, user: Profile = Admin, db: AsyncSession = Depends(get_db)):
    if not key.replace("-", "").replace("_", "").isalnum() or len(key) > 80:
        raise HTTPException(422, "Invalid key")
    s = await db.get(HomepageSection, key)
    if not s:
        s = HomepageSection(key=key)
        db.add(s)
    s.content, s.is_visible, s.sort_order = body.content, body.is_visible, body.sort_order
    await audit(db, user.id, "upsert", "content", key)
    return s


# ---------- students & inbox ----------
@router.get("/students")
async def students(q: str | None = None, page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=100),
                   _: Profile = Admin, db: AsyncSession = Depends(get_db)):
    base = select(Profile).where(Profile.deleted_at.is_(None))
    if q:
        base = base.where(Profile.email.ilike(f"%{q}%") | Profile.full_name.ilike(f"%{q}%"))
    total = await db.scalar(select(func.count()).select_from(base.subquery()))
    rows = (await db.scalars(base.order_by(Profile.created_at.desc()).offset((page - 1) * page_size).limit(page_size))).all()
    return {"items": [{"id": p.id, "email": p.email, "full_name": p.full_name, "is_active": p.is_active,
                       "roles": [r.role.value for r in p.roles], "created_at": p.created_at} for p in rows],
            "total": total, "page": page, "page_size": page_size}


@router.post("/students/{user_id}/suspend", status_code=204)
async def suspend(user_id: uuid.UUID, user: Profile = Admin, db: AsyncSession = Depends(get_db)):
    p = await db.get(Profile, user_id)
    if not p:
        raise HTTPException(404, "User not found")
    if {r.role for r in p.roles} & {Role.super_admin} and Role.super_admin not in {r.role for r in user.roles}:
        raise HTTPException(403, "Only a super admin can suspend a super admin")
    p.is_active = False
    await audit(db, user.id, "suspend", "user", str(user_id))


@router.post("/students/{user_id}/reactivate", status_code=204)
async def reactivate(user_id: uuid.UUID, user: Profile = Admin, db: AsyncSession = Depends(get_db)):
    p = await db.get(Profile, user_id)
    if not p:
        raise HTTPException(404, "User not found")
    p.is_active = True
    await audit(db, user.id, "reactivate", "user", str(user_id))


@router.put("/students/{user_id}/role", status_code=204)
async def set_role(user_id: uuid.UUID, role: Role, user: Profile = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    if Role.super_admin not in {r.role for r in user.roles}:
        raise HTTPException(403, "Only a super admin can change roles")
    p = await db.get(Profile, user_id)
    if not p:
        raise HTTPException(404, "User not found")
    wanted = {Role.student, role}
    for r in list(p.roles):
        if r.role not in wanted:
            p.roles.remove(r)
    have = {r.role for r in p.roles}
    for r in wanted - have:
        p.roles.append(UserRole(role=r))
    await audit(db, user.id, "set_role", "user", str(user_id), role=role.value)


@router.get("/contact-submissions")
async def inbox(page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=100),
                _: Profile = Admin, db: AsyncSession = Depends(get_db)):
    total = await db.scalar(select(func.count()).select_from(ContactSubmission))
    rows = (await db.scalars(select(ContactSubmission).order_by(ContactSubmission.created_at.desc())
                             .offset((page - 1) * page_size).limit(page_size))).all()
    return {"items": [{"id": r.id, "name": r.name, "email": r.email, "subject": r.subject, "message": r.message,
                       "is_read": r.is_read, "created_at": r.created_at} for r in rows],
            "total": total, "page": page, "page_size": page_size}


@router.post("/contact-submissions/{sid}/read", status_code=204)
async def mark_read(sid: uuid.UUID, _: Profile = Admin, db: AsyncSession = Depends(get_db)):
    r = await db.get(ContactSubmission, sid)
    if r:
        r.is_read = True
