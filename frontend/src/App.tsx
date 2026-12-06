import { Suspense, lazy } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./features/auth/AuthContext";
import { Layout } from "./components/Layout";
import { ErrorBoundary, Spinner } from "./components/ui";

const Home = lazy(() => import("./pages/Home"));
const About = lazy(() => import("./pages/About"));
const Courses = lazy(() => import("./pages/Courses"));
const CourseDetail = lazy(() => import("./pages/CourseDetail"));
const Contact = lazy(() => import("./pages/Contact"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Auth = import("./pages/Auth");
const Login = lazy(() => Auth.then((m) => ({ default: m.Login })));
const Register = lazy(() => Auth.then((m) => ({ default: m.Register })));
const Forgot = lazy(() => Auth.then((m) => ({ default: m.ForgotPassword })));
const Reset = lazy(() => Auth.then((m) => ({ default: m.ResetPassword })));
const Testimonials = lazy(() => import("./pages/Testimonials"));

export function Protected({ children }: { children: JSX.Element }) {
  const { session, loading } = useAuth();
  if (loading) return <Spinner />;
  return session ? children : <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <BrowserRouter>
          <Suspense fallback={<Spinner />}>
            <Routes>
              <Route element={<Layout />}>
                <Route index element={<Home />} />
                <Route path="about" element={<About />} />
                <Route path="courses" element={<Courses />} />
                <Route path="courses/:slug" element={<CourseDetail />} />
                <Route path="contact" element={<Contact />} />
                <Route path="login" element={<Login />} />
                <Route path="register" element={<Register />} />
                <Route path="forgot-password" element={<Forgot />} />
                <Route path="reset-password" element={<Reset />} />
                <Route path="dashboard" element={<Protected><Dashboard /></Protected>} />
                <Route path="*" element={<div className="container-page py-24 text-center"><h1 className="text-3xl">Page not found</h1></div>} />
                <Route path="testimonials" element={<Testimonials />} />
              </Route>
            </Routes>
          </Suspense>
        </BrowserRouter>
      </AuthProvider>
    </ErrorBoundary>
  );
}
