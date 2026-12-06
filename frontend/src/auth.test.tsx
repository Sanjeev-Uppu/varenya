import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { vi } from "vitest";

const state = { session: null as unknown, loading: false };
vi.mock("./features/auth/AuthContext", () => ({
  useAuth: () => state, AuthProvider: ({ children }: any) => children,
}));
import { Protected } from "./App";

const renderAt = () => render(
  <MemoryRouter initialEntries={["/dashboard"]}><Routes>
    <Route path="/dashboard" element={<Protected><p>secret</p></Protected>} />
    <Route path="/login" element={<p>login page</p>} />
  </Routes></MemoryRouter>);

describe("protected route", () => {
  it("redirects anonymous visitors to login", () => { state.session = null; renderAt(); expect(screen.getByText("login page")).toBeInTheDocument(); });
  it("shows content when signed in", () => { state.session = { access_token: "t" }; renderAt(); expect(screen.getByText("secret")).toBeInTheDocument(); });
});
