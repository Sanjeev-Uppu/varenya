
import axios from "axios";
import { supabase } from "./supabase";

export const api = axios.create({
  baseURL:
    import.meta.env.VITE_API_BASE_URL ||
    "http://localhost:8000/api/v1",
  timeout: 20000,
});


api.interceptors.request.use(async (cfg) => {
  const { data, error } = await supabase.auth.getSession();

  if (error) {
    console.error("Unable to retrieve Supabase session:", error.message);
  }

  const accessToken = data.session?.access_token;

  if (accessToken) {
    cfg.headers.set("Authorization", `Bearer ${accessToken}`);
  } else {
    console.warn("No Supabase access token available for API request:", cfg.url);
  }

  return cfg;
});


export const errorMessage = (e: unknown): string => {
  if (axios.isAxiosError(e)) {
    const d = e.response?.data?.detail;

    if (typeof d === "string") {
      return d;
    }

    if (Array.isArray(d) && d[0]?.msg) {
      return d[0].msg;
    }

    if (!e.response) {
      return "Can't reach the server. Check your connection and try again.";
    }
  }

  return "Something went wrong. Please try again.";
};

export interface Category {
  id: string;
  name: string;
  slug: string;
}

export interface Course {
  id: string;
  slug: string;
  title: string;
  short_description: string;
  thumbnail_url: string | null;
  category: Category | null;
  instructor: {
    name: string;
    bio: string;
  } | null;
  level: string;
  price: string;
  discount_price: string | null;
  currency: string;
  duration_minutes: number;
  module_count: number;
  rating_avg: string;
  rating_count: number;
}

export interface Lesson {
  id: string;
  title: string;
  description: string;
  duration_seconds: number;
  is_preview: boolean;
}

export interface CourseModule {
  id: string;
  title: string;
  is_locked: boolean;
  lessons: Lesson[];
}

export interface CourseDetail extends Course {
  description: string;
  intro_video_id: string | null;
  learning_outcomes: string[];
  requirements: string[];
  target_audience: string[];
  modules: CourseModule[];
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

export interface Section {
  key: string;
  content: Record<string, any>;
}

export const formatPrice = (
  v: string | number,
  currency = "INR",
) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(Number(v));

export const formatDuration = (min: number) =>
  min >= 60
    ? `${Math.floor(min / 60)}h ${min % 60}m`
    : `${min}m`;


export interface CourseDetail extends Course {
  description: string;
  intro_video_id: string | null;
  learning_outcomes: string[];
  requirements: string[];
  target_audience: string[];
  modules: {
    id: string;
    title: string;
    is_locked: boolean;
    lessons: Lesson[];
  }[];
}
