
import axios, {
  AxiosHeaders,
  type InternalAxiosRequestConfig,
} from "axios";

import { supabase } from "./supabase";

// --------------------------------------------------
// API CONFIGURATION
// --------------------------------------------------

export const api = axios.create({
  baseURL:
    import.meta.env.VITE_API_BASE_URL ||
    "http://localhost:8000/api/v1",
  timeout: 20000,
  headers: {
    "Content-Type": "application/json",
    Accept: "application/json",
  },
});

// --------------------------------------------------
// AUTHENTICATION INTERCEPTOR
// --------------------------------------------------

api.interceptors.request.use(
  async (cfg: InternalAxiosRequestConfig) => {
    cfg.headers = AxiosHeaders.from(cfg.headers);

    if (
      typeof FormData !== "undefined" &&
      cfg.data instanceof FormData
    ) {
      cfg.headers.delete("Content-Type");
    }

    try {
      const { data, error } = await supabase.auth.getSession();

      if (error) {
        console.error(
          "Unable to retrieve Supabase session:",
          error.message
        );
      }

      const accessToken = data.session?.access_token;

      if (accessToken) {
        cfg.headers.set(
          "Authorization",
          `Bearer ${accessToken}`
        );
      } else {
        cfg.headers.delete("Authorization");

        console.warn(
          "No Supabase access token available for API request:",
          cfg.url
        );
      }
    } catch (error) {
      cfg.headers.delete("Authorization");

      console.error(
        "Authentication session retrieval failed:",
        error
      );
    }

    return cfg;
  },
  (error) => Promise.reject(error)
);

// --------------------------------------------------
// BACKEND VALIDATION ERROR HANDLING
// --------------------------------------------------

function extractValidationMessage(detail: unknown): string | null {
  if (typeof detail === "string") {
    return detail.trim() || null;
  }

  if (Array.isArray(detail)) {
    const messages = detail
      .map((item: any) => {
        if (typeof item === "string") {
          return item;
        }

        if (item && typeof item === "object") {
          const message =
            typeof item.msg === "string"
              ? item.msg
              : typeof item.message === "string"
                ? item.message
                : null;

          if (!message) return null;

          const location = Array.isArray(item.loc)
            ? item.loc
                .filter(
                  (part: unknown) =>
                    typeof part === "string" ||
                    typeof part === "number"
                )
                .filter(
                  (part: string | number) =>
                    !["body", "query", "path", "header"].includes(
                      String(part)
                    )
                )
                .join(" → ")
            : "";

          return location
            ? `${location}: ${message}`
            : message;
        }

        return null;
      })
      .filter(
        (message): message is string =>
          typeof message === "string" && message.length > 0
      );

    return messages.length > 0
      ? messages.join("\n")
      : null;
  }

  if (detail && typeof detail === "object") {
    const value = detail as Record<string, unknown>;

    if (typeof value.message === "string") {
      return value.message;
    }

    if (typeof value.msg === "string") {
      return value.msg;
    }

    if (typeof value.error === "string") {
      return value.error;
    }
  }

  return null;
}

// --------------------------------------------------
// GLOBAL API ERROR MESSAGE
// --------------------------------------------------

export const errorMessage = (error: unknown): string => {
  if (axios.isAxiosError(error)) {
    const response = error.response;
    const status = response?.status;
    const data = response?.data;

    if (data && typeof data === "object") {
      const responseData = data as Record<string, unknown>;

      const serverMessage =
        extractValidationMessage(responseData.detail) ||
        extractValidationMessage(responseData.message) ||
        extractValidationMessage(responseData.error);

      if (serverMessage) {
        return serverMessage;
      }
    }

    switch (status) {
      case 400:
        return "Invalid request. Please check your information and try again.";
      case 401:
        return "Your session has expired or you are not logged in. Please log in again.";
      case 403:
        return "You don't have permission to perform this action.";
      case 404:
        return "The requested information could not be found.";
      case 408:
        return "The request took too long. Please try again.";
      case 409:
        return "This action conflicts with existing information.";
      case 413:
        return "The uploaded file is too large.";
      case 415:
        return "This file format or request type is not supported.";
      case 422:
        return "Please check the entered information and correct the highlighted fields.";
      case 429:
        return "Too many requests. Please wait a moment and try again.";
      case 500:
        return "Something went wrong on the server. Please try again later.";
      case 502:
      case 503:
      case 504:
        return "The server is temporarily unavailable. Please try again later.";
      default:
        break;
    }

    if (error.code === "ECONNABORTED") {
      return "The request timed out. Please try again.";
    }

    if (error.code === "ERR_NETWORK" || !response) {
      return "Can't reach the server. Check your connection and try again.";
    }

    if (error.message) {
      return error.message;
    }
  }

  if (error instanceof Error && error.message) {
    return error.message;
  }

  return "Something went wrong. Please try again.";
};

// --------------------------------------------------
// CATEGORY
// --------------------------------------------------

export interface Category {
  id: string;
  name: string;
  slug: string;
}

// --------------------------------------------------
// COURSE
// --------------------------------------------------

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

// --------------------------------------------------
// LESSON
// --------------------------------------------------

export interface Lesson {
  id: string;
  title: string;
  description: string;
  duration_seconds: number;
  is_preview: boolean;
}

// --------------------------------------------------
// COURSE MODULE
// --------------------------------------------------

export interface CourseModule {
  id: string;
  title: string;
  is_locked: boolean;
  lessons: Lesson[];
}

// --------------------------------------------------
// COURSE DETAIL
// --------------------------------------------------

export interface CourseDetail extends Course {
  description: string;
  intro_video_id: string | null;
  learning_outcomes: string[];
  requirements: string[];
  target_audience: string[];
  modules: CourseModule[];
}

// --------------------------------------------------
// PAGINATION
// --------------------------------------------------

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

// --------------------------------------------------
// CMS SECTION
// --------------------------------------------------

export interface Section {
  key: string;
  content: Record<string, any>;
}

// --------------------------------------------------
// PRICE FORMATTER
// --------------------------------------------------

export const formatPrice = (
  value: string | number,
  currency = "INR"
): string => {
  const amount = Number(value);

  if (!Number.isFinite(amount)) {
    return "Price unavailable";
  }

  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toLocaleString("en-IN")}`;
  }
};

// --------------------------------------------------
// DURATION FORMATTER
// --------------------------------------------------

export const formatDuration = (min: number): string => {
  if (!Number.isFinite(min) || min < 0) {
    return "Duration unavailable";
  }

  return min >= 60
    ? `${Math.floor(min / 60)}h ${min % 60}m`
    : `${min}m`;
};

// --------------------------------------------------
// RESUMABLE UPLOADS
// --------------------------------------------------

export type UploadType = "video" | "document";

export type UploadProvider =
  | "bunny"
  | "supabase"
  | "bunny_storage";

export type UploadSessionStatus =
  | "pending"
  | "uploading"
  | "completed"
  | "failed"
  | "cancelled"
  | "expired";

export interface CreateUploadSessionRequest {
  upload_type: UploadType;
  filename: string;
  content_type: string;
  size_bytes: number;
  idempotency_key: string;
}

export interface BunnyUploadCredentials {
  video_id: string;
  library_id: string;
  endpoint: string;
  signature: string;
  expires: number;
  expires_in: number;
}

export interface SupabaseUploadCredentials {
  endpoint: string;
  token: string;
  bucket: string;
  object_key: string;
  expires_in: number;
}

export interface BunnyStorageUploadCredentials {
  upload_id: string;
  object_key: string;
  part_size_bytes: number;
  part_url_expiry_seconds: number;
  max_parts: number;
}

export type UploadCredentials =
  | BunnyUploadCredentials
  | SupabaseUploadCredentials
  | BunnyStorageUploadCredentials;

export interface UploadSession {
  session_id: string;
  provider: UploadProvider;
  upload_type: UploadType;
  filename: string;
  content_type: string;
  expected_size_bytes: number;
  status: UploadSessionStatus;
  expires_at: string;
  upload: UploadCredentials;
}

export interface MultipartUploadPart {
  PartNumber: number;
  ETag: string;
}

export interface CompleteUploadSessionRequest {
  title?: string;
  parts?: MultipartUploadPart[];
}

export interface UploadPartUrlResponse {
  upload_url: string;
}

export interface FailUploadSessionRequest {
  error_message: string;
}

// --------------------------------------------------
// CREATE UPLOAD SESSION
// --------------------------------------------------

export const createUploadSession = async (
  lessonId: string,
  payload: CreateUploadSessionRequest
): Promise<UploadSession> => {
  const { data } = await api.post<UploadSession>(
    `/admin/lessons/${lessonId}/upload-sessions`,
    payload
  );

  return data;
};

// --------------------------------------------------
// MARK UPLOAD AS STARTED
// --------------------------------------------------

export const markUploadStarted = async (
  sessionId: string
): Promise<void> => {
  await api.post(
    `/admin/upload-sessions/${sessionId}/started`
  );
};

// --------------------------------------------------
// GET BUNNY STORAGE PART URL
// --------------------------------------------------

export const getUploadPartUrl = async (
  sessionId: string,
  partNumber: number
): Promise<UploadPartUrlResponse> => {
  const { data } = await api.post<UploadPartUrlResponse>(
    `/admin/upload-sessions/${sessionId}/parts/${partNumber}/url`
  );

  return data;
};

// --------------------------------------------------
// COMPLETE UPLOAD
// --------------------------------------------------

export const completeUploadSession = async (
  sessionId: string,
  payload: CompleteUploadSessionRequest = {}
): Promise<void> => {
  await api.post(
    `/admin/upload-sessions/${sessionId}/complete`,
    payload
  );
};

// --------------------------------------------------
// REPORT UPLOAD FAILURE
// --------------------------------------------------

export const failUploadSession = async (
  sessionId: string,
  payload: FailUploadSessionRequest
): Promise<void> => {
  await api.post(
    `/admin/upload-sessions/${sessionId}/failed`,
    payload
  );
};

// --------------------------------------------------
// CANCEL UPLOAD
// --------------------------------------------------

export const cancelUploadSession = async (
  sessionId: string
): Promise<void> => {
  await api.post(
    `/admin/upload-sessions/${sessionId}/cancel`
  );
};
