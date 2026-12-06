
# Varenya Creators

An online learning platform built with React, TypeScript, Tailwind CSS, FastAPI, PostgreSQL, and Supabase Authentication.

Brand colors (burgundy and beige) are managed centrally in:

`frontend/src/theme/theme.css`

## Project Status

### Phase 1 – Foundation

**Implemented**
- Backend database schema and initial Alembic migration.
- Supabase JWT authentication.
- Four user roles and role-based authorization.
- Public course APIs with search, filters, sorting, and pagination.
- Public course visibility restricted to published courses.
- Student learning progress API with enrollment checks.
- Admin APIs for:
  - Courses, modules, and lessons.
  - Lesson reordering.
  - Categories.
  - Testimonials and FAQs.
  - Homepage CMS content.
  - Student management, suspension, and role changes.
  - Contact submissions and audit logs.
- Seed command.
- Security headers, CORS, and health check.
- Frontend home, about, courses, course details, and contact pages.
- Registration, login, forgot password, and reset password.
- Protected student dashboard.
- Centralized theme design tokens.
- Lazy-loaded routes and error boundary.

**Verification**
- Backend test suite: 20 tests passing.
- One Pydantic serialization warning remains under investigation.

### Planned Phases

**Phase 2 – Admin Dashboard**
- Admin dashboard UI.
- Course and lesson management screens.
- Student management.
- Course pricing and publishing controls.
- Testimonials, FAQs, and homepage content management.

**Phase 3 – Student Dashboard**
- My Learning.
- Purchased courses.
- Continue learning.
- Lesson progress tracking.
- Student settings and saved courses.

**Phase 4 – Video and Storage**
- Direct-to-storage uploads using secure upload credentials.
- Bunny Stream video integration.
- Signed playback authorization.
- Lesson player UI.

**Phase 5 – Payments**
- Razorpay checkout.
- Server-side payment verification.
- Razorpay webhooks.
- Enrollment after verified payment.
- Course-specific pricing.
- Lifetime course access.
- Refund handling and access revocation.

**Phase 6 – Deployment and Launch**
- Staging and production deployment.
- Security and performance checks.
- Database backups and monitoring.
- End-to-end testing.

Until payment integration is implemented, enrollment is currently managed through the existing enrollment mechanism.

## Technology Stack

### Frontend
- React
- TypeScript
- Tailwind CSS
- Vite
- Supabase Authentication

### Backend
- Python
- FastAPI
- SQLAlchemy
- PostgreSQL
- Alembic
- Supabase JWT verification

### Planned Integrations
- Razorpay – Payments
- Bunny Stream – Video streaming
- Cloudflare – DNS, CDN, and security
- Cloudflare R2 or compatible storage – General file storage

## Local Development Setup

### Prerequisites
- Python
- Node.js and npm
- PostgreSQL or Supabase project

### 1. Configure Supabase

1. Create a Supabase project.
2. Copy the project URL and anon key.
3. Configure the JWKS URL:

   `https://<ref>.supabase.co/auth/v1/.well-known/jwks.json`

4. Copy the PostgreSQL connection string.
5. Use the `postgresql+asyncpg://` connection format.
6. Enable email confirmation under Supabase Authentication settings.

Set `SUPER_ADMIN_EMAIL` in the backend environment file to the intended administrator email.

After registering and logging in with that email, the account is promoted according to the application's super-admin logic.

### 2. Backend Setup

```powershell
cd backend

python -m venv venv

.\venv\Scripts\Activate.ps1

python -m pip install -r requirements.txt

alembic upgrade head

python -m app.seed

uvicorn app.main:app --reload
```

Configure environment variables using `backend/.env.example`.

### 3. Frontend Setup

```powershell
cd frontend

npm install

npm run dev
```

Configure environment variables using `frontend/.env.example`.

To create a production build:

```powershell
npm run build
```

### 4. Docker Setup

Configure the required environment files and run:

```powershell
docker compose up --build
```

## Testing

### Backend

```powershell
cd backend

python -m pytest -q
```

Install development dependencies when needed:

```powershell
python -m pip install -r requirements-dev.txt
```

### Frontend

```powershell
cd frontend

npm test

npm run build
```

## Deployment

### Frontend
The frontend generates a static production build in:

`frontend/dist`

Possible hosting providers:
- Cloudflare Pages
- Vercel
- Netlify

### Backend
The backend runs as a containerized FastAPI application.

Possible hosting providers:
- Render
- Railway
- Fly.io
- AWS ECS

Run database migrations during deployment:

```bash
alembic upgrade head
```

Set `APP_ENV=production` in production.

The current contact-form rate limiter is process-local. Redis or another shared rate-limiting solution should be considered before running multiple backend instances.

## Security Notes

- Never commit `.env` files or secrets.
- Keep payment and video-provider API keys on the backend.
- Verify payments server-side before granting course access.
- Protect paid lesson playback with backend authorization.
- Use HTTPS in production.
- Restrict CORS to trusted frontend origins.
- Back up the production database regularly.
