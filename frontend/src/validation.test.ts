import { contactSchema, loginSchema, registerSchema } from "./features/auth/schemas";

describe("form validation", () => {
  it("rejects bad emails on login", () => expect(loginSchema.safeParse({ email: "nope", password: "x" }).success).toBe(false));
  it("requires 8+ char passwords with a number", () => {
    const base = { full_name: "Asha Rao", email: "a@b.co" };
    expect(registerSchema.safeParse({ ...base, password: "short1" }).success).toBe(false);
    expect(registerSchema.safeParse({ ...base, password: "longpassword" }).success).toBe(false);
    expect(registerSchema.safeParse({ ...base, password: "longpass1" }).success).toBe(true);
  });
  it("validates contact form", () => {
    expect(contactSchema.safeParse({ name: "", email: "a@b.co", subject: "s", message: "hello there" }).success).toBe(false);
    expect(contactSchema.safeParse({ name: "A", email: "a@b.co", subject: "s", message: "hello there" }).success).toBe(true);
  });
});
