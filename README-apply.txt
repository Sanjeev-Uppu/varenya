# Varenya Creators course update

This patch updates the existing database-backed course workflow.

## Changed files
- backend/app/seed.py: idempotently updates and publishes Content Creation and Digital Marketing, adds starter curriculum outlines, and keeps Content Creation first (sort_order=0).
- frontend/src/pages/Home.tsx: shows the two courses and labels the first as Featured Course.
- frontend/src/pages/Dashboard.tsx: displays the public course catalogue to signed-in students, separately displays actual enrolments/progress, and links each course to its detail page.
- frontend/src/components/ui.tsx: removes the premature Enroll now action from course cards.
- frontend/src/pages/CourseDetail.tsx: keeps the existing full detail/curriculum page and explains that subscriptions/enrolment will open in a later phase.

## Apply
Copy the files into the matching paths in your Varenya project.

From the backend directory, run:
    python -m app.seed

Then restart the backend and frontend.

## Notes
- Existing public API already filters for published courses and sorts by sort_order. No database migration is required.
- Existing /courses/{slug} endpoint and React route already provide the course detail page.
- Starter module and lesson names are an initial curriculum outline, not finished lesson videos or teaching materials.
- No subscription, payment, or lesson access system is enabled by this patch.
- The seed preserves existing course image, instructor, price and any existing modules. It only creates the starter curriculum when a course currently has no modules.
