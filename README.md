<<<<<<< HEAD
# Varenya Creators

Online course platform. React + TypeScript + Tailwind frontend, FastAPI + PostgreSQL backend, Supabase Auth.
Brand colors (burgundy, beige) live in one file: `frontend/src/theme/theme.css`.

## Status: Phase 1

**Built and verified**
- Backend: 20-table schema + Alembic migration, Supabase JWT verification, 4 roles, public course API
  (search, filters, sort, pagination, admin-controlled order), student progress API with enrollment checks,
  admin API (courses, modules, lessons, reorder, categories, testimonials, FAQs, CMS content, students,
  suspend/role change, contact inbox, audit log), seed command, security headers, CORS, health check.
- Frontend: home, about, courses (filters), course details, contact, register/login/forgot/reset (Supabase),
  protected student dashboard, themed design tokens, lazy-loaded routes, error boundary.

**Not built yet (planned phases)**
- Phase 2: Razorpay checkout + webhooks, enrollment on verified payment, coupons.
- Phase 3: Direct-to-storage uploads (S3/R2 presigned multipart), Bunny Stream signed playback, lesson player UI.
- Phase 4: Admin dashboard UI (the admin API exists; the screens do not), student dashboard extras (saved courses, settings).
Until Phase 2 there is no way to become enrolled except by inserting an enrollment row.

## Setup
External services first:
1. **Supabase**: create a project. Copy Project URL, anon key, JWKS URL
   (`https://<ref>.supabase.co/auth/v1/.well-known/jwks.json`) and the Postgres connection string
   (use the `postgresql+asyncpg://` form). Enable email confirmation under Auth settings.
2. Set `SUPER_ADMIN_EMAIL` in `backend/.env` to your email. After you sign up and log in once, that account becomes super admin.

Backend:
```
cd backend && cp .env.example .env     # fill in values
pip install -r requirements.txt
alembic upgrade head
python -m app.seed
uvicorn app.main:app --host 0.0.0.0 --port 8000
```
Frontend:
```
cd frontend && cp .env.example .env    # fill in public values
npm install && npm run dev             # or: npm run build
```
Docker: `cp .env.example .env`, fill both env files, then `docker compose up --build`.

## Tests
`cd backend && pip install -r requirements-dev.txt && pytest` · `cd frontend && npm test`

## Deploy
Frontend is static (`frontend/dist`): Cloudflare Pages, Netlify, Vercel or the included nginx image.
Backend is a stateless container (Render, Railway, Fly.io, ECS). Run `alembic upgrade head` on release.
Set `APP_ENV=production` to disable /docs. The contact-form rate limiter is per-process; use Redis before running multiple instances.
=======
# varenya
varenya product
>>>>>>> fe9afac43a11d59c9d35d3de8c55b7b9547057df
