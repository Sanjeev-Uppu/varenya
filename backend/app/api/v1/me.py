import uuid
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select, func
from sqlalchemy.orm import selectinload
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.db import get_db
from app.core.deps import current_user
from app.models import Course, Enrollment, Lesson, LessonProgress, Module, Profile
from app.schemas import CourseCard, ProfileOut, ProfileUpdate, ProgressIn
from app.api.v1.public import card

router = APIRouter(prefix="/me", tags=["student"])


def profile_out(p: Profile) -> ProfileOut:
    return ProfileOut(id=p.id, email=p.email, full_name=p.full_name, avatar_url=p.avatar_url,
                      phone=p.phone, roles=[r.role.value for r in p.roles])


@router.get("", response_model=ProfileOut)
async def me(user: Profile = Depends(current_user)):
    return profile_out(user)


@router.patch("", response_model=ProfileOut)
async def update_me(body: ProfileUpdate, user: Profile = Depends(current_user)):
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(user, k, v)
    return profile_out(user)


async def _require_enrollment(db: AsyncSession, user_id: uuid.UUID, course_id: uuid.UUID):
    e = await db.scalar(select(Enrollment).where(Enrollment.user_id == user_id,
                                                 Enrollment.course_id == course_id,
                                                 Enrollment.is_active.is_(True)))
    if not e:
        raise HTTPException(403, "You are not enrolled in this course")
    return e


@router.get("/courses")
async def my_courses(user: Profile = Depends(current_user), db: AsyncSession = Depends(get_db)):
    rows = (await db.execute(
        select(Course, Enrollment).join(Enrollment, Enrollment.course_id == Course.id)
        .where(Enrollment.user_id == user.id, Enrollment.is_active.is_(True))
        .options(selectinload(Course.modules).selectinload(Module.lessons)))).unique().all()
    out = []
    for course, enr in rows:
        ids = [l.id for m in course.modules for l in m.lessons]
        done = 0
        if ids:
            done = await db.scalar(select(func.count()).select_from(LessonProgress).where(
                LessonProgress.user_id == user.id, LessonProgress.lesson_id.in_(ids),
                LessonProgress.completed.is_(True))) or 0
        out.append({"course": card(course), "lessons_total": len(ids), "lessons_completed": done,
                    "enrolled_at": enr.created_at, "completed_at": enr.completed_at})
    return out


@router.get("/courses/{slug}/learn")
async def learn(slug: str, user: Profile = Depends(current_user), db: AsyncSession = Depends(get_db)):
    c = (await db.execute(select(Course).where(Course.slug == slug, Course.deleted_at.is_(None))
                          .options(selectinload(Course.modules).selectinload(Module.lessons)
                                   .selectinload(Lesson.resources)))).unique().scalar_one_or_none()
    if not c:
        raise HTTPException(404, "Course not found")
    await _require_enrollment(db, user.id, c.id)
    prog = {p.lesson_id: p for p in (await db.scalars(select(LessonProgress).where(
        LessonProgress.user_id == user.id))).all()}
    return {"id": c.id, "title": c.title, "modules": [
        {"id": m.id, "title": m.title, "lessons": [
            {"id": l.id, "title": l.title, "description": l.description, "has_video": bool(l.video_id),
             "duration_seconds": l.duration_seconds,
             "resources": [{"id": r.id, "title": r.title} for r in l.resources],
             "position_seconds": prog[l.id].position_seconds if l.id in prog else 0,
             "completed": prog[l.id].completed if l.id in prog else False} for l in m.lessons]}
        for m in c.modules]}


@router.put("/lessons/{lesson_id}/progress")
async def save_progress(lesson_id: uuid.UUID, body: ProgressIn, user: Profile = Depends(current_user),
                        db: AsyncSession = Depends(get_db)):
    lesson = await db.get(Lesson, lesson_id)
    if not lesson:
        raise HTTPException(404, "Lesson not found")
    module = await db.get(Module, lesson.module_id)
    await _require_enrollment(db, user.id, module.course_id)
    p = await db.scalar(select(LessonProgress).where(LessonProgress.user_id == user.id,
                                                     LessonProgress.lesson_id == lesson_id))
    if not p:
        p = LessonProgress(user_id=user.id, lesson_id=lesson_id)
        db.add(p)
    p.position_seconds = body.position_seconds
    if body.completed is not None:
        p.completed = body.completed
    return {"position_seconds": p.position_seconds, "completed": bool(p.completed)}
