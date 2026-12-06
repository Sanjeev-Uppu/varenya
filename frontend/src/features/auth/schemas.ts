import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().email("Enter a valid email address"),
  password: z.string().min(1, "Enter your password"),
});
export const registerSchema = z.object({
  full_name: z.string().trim().min(2, "Enter your full name"),
  email: z.string().email("Enter a valid email address"),
  password: z.string().min(8, "Use at least 8 characters").regex(/\d/, "Include at least one number"),
});
export const contactSchema = z.object({
  name: z.string().trim().min(1, "Enter your name"),
  email: z.string().email("Enter a valid email address"),
  subject: z.string().trim().min(1, "Enter a subject"),
  message: z.string().trim().min(5, "Write at least 5 characters"),
});
