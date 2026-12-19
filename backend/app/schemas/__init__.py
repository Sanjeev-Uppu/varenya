
import uuid
from decimal import Decimal
from typing import Generic, TypeVar, Literal

from datetime import datetime
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    model_validator,
)

from app.models import CourseStatus, Level


T = TypeVar("T")


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class Page(BaseModel, Generic[T]):
    items: list[T]
    total: int
    page: int
    page_size: int


class CategoryOut(ORM):
    id: uuid.UUID
    name: str
    slug: str
    sort_order: int = 0


class CategoryIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    slug: str = Field(
        min_length=1,
        max_length=140,
        pattern=r"^[a-z0-9-]+$",
    )
    sort_order: int = 0


class InstructorOut(ORM):
    id: uuid.UUID
    name: str
    bio: str
    photo_url: str | None


class InstructorIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    bio: str = ""
    photo_url: str | None = None


class CourseCard(ORM):
    id: uuid.UUID
    slug: str
    title: str
    short_description: str
    thumbnail_url: str | None
    category: CategoryOut | None
    instructor: InstructorOut | None
    level: Level
    price: Decimal
    discount_price: Decimal | None
    currency: str
    duration_minutes: int
    module_count: int = 0
    rating_avg: Decimal
    rating_count: int
    enrollment_count: int
    status: CourseStatus


class LessonOut(ORM):
    id: uuid.UUID
    title: str
    description: str = ""
    duration_seconds: int
    is_preview: bool
    sort_order: int
    has_video: bool = False


class ModuleOut(ORM):
    id: uuid.UUID
    title: str
    sort_order: int
    is_locked: bool
    lessons: list[LessonOut]


class CourseDetail(CourseCard):
    description: str
    intro_video_id: str | None
    learning_outcomes: list[str]
    requirements: list[str]
    target_audience: list[str]
    modules: list[ModuleOut]


class AdminLessonOut(LessonOut):
    video_id: str | None = None


class AdminModuleOut(ModuleOut):
    lessons: list[AdminLessonOut]


class AdminCourseDetail(CourseDetail):
    modules: list[AdminModuleOut]


class CourseIn(BaseModel):
    slug: str = Field(
        min_length=1,
        max_length=200,
        pattern=r"^[a-z0-9-]+$",
    )
    title: str = Field(min_length=1, max_length=250)
    short_description: str = Field("", max_length=500)
    description: str = ""
    thumbnail_url: str | None = None
    intro_video_id: str | None = None
    category_id: uuid.UUID | None = None
    instructor_id: uuid.UUID | None = None
    level: Level = Level.beginner

    price: Decimal = Field(
        default=Decimal("0.00"),
        ge=0,
    )
    discount_price: Decimal | None = Field(
        default=None,
        ge=0,
    )

    duration_minutes: int = Field(0, ge=0)

    learning_outcomes: list[str] = Field(default_factory=list)
    requirements: list[str] = Field(default_factory=list)
    target_audience: list[str] = Field(default_factory=list)

    sort_order: int = 0

    @model_validator(mode="after")
    def validate_discount_price(self):
        if (
            self.discount_price is not None
            and self.discount_price > self.price
        ):
            raise ValueError(
                "Discount price cannot be greater than regular price."
            )

        return self


class CourseUpdate(BaseModel):
    slug: str | None = Field(
        None,
        min_length=1,
        max_length=200,
        pattern=r"^[a-z0-9-]+$",
    )
    title: str | None = Field(
        None,
        min_length=1,
        max_length=250,
    )
    short_description: str | None = Field(
        None,
        max_length=500,
    )
    description: str | None = None
    thumbnail_url: str | None = None
    intro_video_id: str | None = None
    category_id: uuid.UUID | None = None
    instructor_id: uuid.UUID | None = None
    level: Level | None = None

    price: Decimal | None = Field(None, ge=0)
    discount_price: Decimal | None = Field(None, ge=0)

    duration_minutes: int | None = Field(None, ge=0)

    learning_outcomes: list[str] | None = None
    requirements: list[str] | None = None
    target_audience: list[str] | None = None

    sort_order: int | None = None

    @model_validator(mode="after")
    def validate_discount_price(self):
        if (
            self.price is not None
            and self.discount_price is not None
            and self.discount_price > self.price
        ):
            raise ValueError(
                "Discount price cannot be greater than regular price."
            )

        return self


class ModuleIn(BaseModel):
    title: str = Field(min_length=1, max_length=250)
    is_locked: bool = True


class ModuleUpdate(BaseModel):
    title: str | None = Field(
        None,
        min_length=1,
        max_length=250,
    )
    is_locked: bool | None = None


class LessonIn(BaseModel):
    title: str = Field(min_length=1, max_length=250)
    description: str = ""
    video_id: str | None = None
    duration_seconds: int = Field(0, ge=0)
    is_preview: bool = False


class ReorderIn(BaseModel):
    ids: list[uuid.UUID]


class ContactIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    email: EmailStr
    subject: str = Field(min_length=1, max_length=300)
    message: str = Field(min_length=5, max_length=5000)
    website: str = ""


class TestimonialIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    avatar_url: str | None = None
    feedback: str = Field(min_length=1)
    course_name: str = ""
    rating: int = Field(5, ge=1, le=5)
    is_published: bool = False
    sort_order: int = 0


class TestimonialOut(TestimonialIn, ORM):
    id: uuid.UUID


class FAQIn(BaseModel):
    question: str = Field(min_length=1, max_length=500)
    answer: str = Field(min_length=1)
    course_id: uuid.UUID | None = None
    sort_order: int = 0
    is_published: bool = True


class FAQOut(FAQIn, ORM):
    id: uuid.UUID


class SectionIn(BaseModel):
    content: dict = Field(default_factory=dict)
    is_visible: bool = True
    sort_order: int = 0


class SectionOut(SectionIn, ORM):
    key: str


class ProfileOut(ORM):
    id: uuid.UUID
    email: str
    full_name: str
    avatar_url: str | None
    phone: str | None
    roles: list[str] = Field(default_factory=list)


class ProfileUpdate(BaseModel):
    full_name: str | None = Field(None, max_length=200)
    phone: str | None = Field(None, max_length=30)
    avatar_url: str | None = Field(None, max_length=1000)


class ProgressIn(BaseModel):
    position_seconds: int = Field(0, ge=0)
    completed: bool | None = None


# =========================================================
# Messaging and Notifications
# =========================================================

class ConversationCreate(BaseModel):
    subject: str = Field(min_length=3, max_length=200)
    message: str = Field(min_length=1, max_length=5000)


class MessageCreate(BaseModel):
    body: str = Field(min_length=1, max_length=5000)


class ConversationStatusUpdate(BaseModel):
    status: Literal["open", "resolved"]


class ConversationOut(ORM):
    id: uuid.UUID
    student_id: uuid.UUID
    subject: str
    status: str
    last_message_at: datetime
    created_at: datetime
    student_name: str | None = None
    student_email: str | None = None


class MessageOut(ORM):
    id: UUID
    conversation_id: UUID
    sender_id: UUID
    body: str
    created_at: datetime


class NotificationOut(ORM):
    id: UUID
    conversation_id: UUID | None
    notification_type: str
    title: str
    body: str
    read_at: datetime | None
    created_at: datetime
