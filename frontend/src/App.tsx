import { Suspense, lazy, type ReactElement } from "react";
import {
  BrowserRouter,
  Navigate,
  Outlet,
  Route,
  Routes,
} from "react-router-dom";

import { AuthProvider, useAuth } from "./features/auth/AuthContext";
import { Layout } from "./components/Layout";
import { ErrorBoundary, Spinner } from "./components/ui";
import { useFetch } from "./lib/hooks";

// --------------------------------------------------
// TYPES
// --------------------------------------------------

interface Profile {
  id: string;
  email: string;
  full_name: string | null;
  roles: string[];
}

// --------------------------------------------------
// PUBLIC PAGES
// --------------------------------------------------

const Home = lazy(() => import("./pages/Home"));
const About = lazy(() => import("./pages/About"));
const Courses = lazy(() => import("./pages/Courses"));
const CourseDetail = lazy(() => import("./pages/CourseDetail"));
const Contact = lazy(() => import("./pages/Contact"));
const Testimonials = lazy(() => import("./pages/Testimonials"));

// --------------------------------------------------
// STUDENT PAGES
// --------------------------------------------------

const Dashboard = lazy(() => import("./pages/Dashboard"));
const LessonPlayer = lazy(() => import("./pages/LessonPlayer"));
const Messages = lazy(() => import("./pages/Messages"));
const Notifications = lazy(() => import("./pages/Notifications"));

// --------------------------------------------------
// PROFILE PAGE
// --------------------------------------------------

const ProfilePage = lazy(() => import("./pages/Profile"));

// --------------------------------------------------
// AUTHENTICATION PAGES
// --------------------------------------------------

const Auth = import("./pages/Auth");

const Login = lazy(() => Auth.then((m) => ({ default: m.Login })));
const Register = lazy(() => Auth.then((m) => ({ default: m.Register })));
const Forgot = lazy(() => Auth.then((m) => ({ default: m.ForgotPassword })));
const Reset = lazy(() => Auth.then((m) => ({ default: m.ResetPassword })));

// --------------------------------------------------
// ADMIN PAGES
// --------------------------------------------------

const AdminLayout = lazy(() => import("./components/AdminLayout"));
const AdminDashboard = lazy(() => import("./pages/AdminDashboard"));
const AdminCourses = lazy(() => import("./pages/AdminCourses"));
const AdminCourseEditor = lazy(() => import("./pages/AdminCourseEditor"));
const AdminCourseCurriculum = lazy(
  () => import("./pages/AdminCourseCurriculum"),
);
const AdminStudents = lazy(() => import("./pages/AdminStudents"));
const AdminMessages = lazy(() => import("./pages/AdminMessages"));

// --------------------------------------------------
// AUTHENTICATION PROTECTION
// --------------------------------------------------

export function Protected({
  children,
}: {
  children: ReactElement;
}) {
  const { session, loading } = useAuth();

  if (loading) {
    return <Spinner />;
  }

  return session ? children : <Navigate to="/login" replace />;
}

// --------------------------------------------------
// ADMIN ROLE CHECK
// --------------------------------------------------

function AdminRoleCheck() {
  const {
    data: profile,
    loading,
    error,
  } = useFetch<Profile>("/me");

  if (loading) {
    return <Spinner />;
  }

  if (error || !profile) {
    return (
      <div className="container-page py-24 text-center">
        <h1 className="text-xl font-semibold">
          Unable to verify admin access
        </h1>

        <p className="mt-3 text-sm text-ink-muted">
          {error || "Your profile could not be loaded."}
        </p>

        <a
          href="/dashboard"
          className="btn-outline mt-6 inline-flex"
        >
          Return to dashboard
        </a>
      </div>
    );
  }

  const isAdmin =
    profile.roles?.includes("admin") ||
    profile.roles?.includes("super_admin");

  if (!isAdmin) {
    return <Navigate to="/dashboard" replace />;
  }

  return <Outlet />;
}

// --------------------------------------------------
// STUDENT DASHBOARD ACCESS
// --------------------------------------------------

function DashboardRoleCheck() {
  const {
    data: profile,
    loading,
    error,
  } = useFetch<Profile>("/me");

  if (loading) {
    return <Spinner />;
  }

  if (error || !profile) {
    return (
      <div className="container-page py-24 text-center">
        <h1 className="text-xl font-semibold">
          Unable to load your dashboard
        </h1>

        <p className="mt-3 text-sm text-ink-muted">
          {error || "Your profile could not be loaded."}
        </p>
      </div>
    );
  }

  // Both students and admins can access My Learning.
  return <Dashboard />;
}

// --------------------------------------------------
// ADMIN AUTHENTICATION
// --------------------------------------------------

function ProtectedAdmin() {
  const { session, loading } = useAuth();

  if (loading) {
    return <Spinner />;
  }

  if (!session) {
    return <Navigate to="/login" replace />;
  }

  return <Outlet />;
}

// --------------------------------------------------
// APPLICATION ROUTES
// --------------------------------------------------

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <BrowserRouter>
          <Suspense fallback={<Spinner />}>
            <Routes>
              {/* PUBLIC WEBSITE */}
              <Route element={<Layout />}>
                <Route index element={<Home />} />

                <Route path="about" element={<About />} />

                <Route path="courses" element={<Courses />} />

                <Route
                  path="courses/:slug"
                  element={<CourseDetail />}
                />

                <Route path="contact" element={<Contact />} />

                <Route
                  path="testimonials"
                  element={<Testimonials />}
                />

                {/* AUTHENTICATION */}
                <Route path="login" element={<Login />} />

                <Route path="register" element={<Register />} />

                <Route
                  path="forgot-password"
                  element={<Forgot />}
                />

                <Route
                  path="reset-password"
                  element={<Reset />}
                />

                {/* STUDENT DASHBOARD */}
                <Route
                  path="dashboard"
                  element={
                    <Protected>
                      <DashboardRoleCheck />
                    </Protected>
                  }
                />

                {/* PROFILE */}
                <Route
                  path="profile"
                  element={
                    <Protected>
                      <ProfilePage />
                    </Protected>
                  }
                />

                {/* STUDENT MESSAGES */}
                <Route
                  path="messages"
                  element={
                    <Protected>
                      <Messages />
                    </Protected>
                  }
                />

                {/* STUDENT NOTIFICATIONS */}
                <Route
                  path="notifications"
                  element={
                    <Protected>
                      <Notifications />
                    </Protected>
                  }
                />

                {/* PROTECTED LEARNING PAGE */}
                 
                 {/* PUBLIC LESSON PLAYER
    Backend controls preview and purchased access. */}
<Route
  path="learn/:courseSlug/lessons/:lessonId"
  element={<LessonPlayer />}
/>
                {/* 404 */}
                <Route
                  path="*"
                  element={
                    <div className="container-page py-24 text-center">
                      <h1 className="text-3xl">Page not found</h1>

                      <a
                        href="/courses"
                        className="btn-outline mt-6 inline-flex"
                      >
                        Explore Courses
                      </a>
                    </div>
                  }
                />
              </Route>

              {/* ADMIN DASHBOARD */}
              <Route
                path="/admin"
                element={<ProtectedAdmin />}
              >
                <Route element={<AdminRoleCheck />}>
                  <Route element={<AdminLayout />}>
                    <Route
                      index
                      element={<AdminDashboard />}
                    />

                    {/* COURSE LIST */}
                    <Route
                      path="courses"
                      element={<AdminCourses />}
                    />

                    {/* DEDICATED COURSE EDITOR PAGES */}
                    <Route
                      path="courses/new"
                      element={<AdminCourseEditor />}
                    />

                    <Route
                      path="courses/:courseId/edit"
                      element={<AdminCourseEditor />}
                    />

                    {/* COURSE CURRICULUM */}
                    <Route
                      path="courses/:courseId/curriculum"
                      element={<AdminCourseCurriculum />}
                    />

                    <Route
                      path="students"
                      element={<AdminStudents />}
                    />

                    <Route
                      path="messages"
                      element={<AdminMessages />}
                    />

                    <Route
                      path="notifications"
                      element={<Notifications />}
                    />
                  </Route>
                </Route>
              </Route>
            </Routes>
          </Suspense>
        </BrowserRouter>
      </AuthProvider>
    </ErrorBoundary>
  );
}
