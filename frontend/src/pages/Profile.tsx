
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Camera,
  Check,
  LoaderCircle,
  Trash2,
  UserRound,
  X,
} from "lucide-react";

import { api, errorMessage } from "../lib/api";
import { supabase } from "../lib/supabase";
import { useAuth } from "../features/auth/AuthContext";
import { ErrorNote, Spinner } from "../components/ui";

// --------------------------------------------------
// CONFIGURATION
// --------------------------------------------------

const AVATAR_BUCKET = "avatars";
const MAX_AVATAR_SIZE = 2 * 1024 * 1024;

const ALLOWED_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

const EXTENSION_BY_TYPE: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

// --------------------------------------------------
// TYPES
// --------------------------------------------------

interface UserProfile {
  id: string;
  email: string;
  full_name: string | null;
  avatar_url: string | null;
  phone: string | null;
  roles: string[];
}

type Operation = "idle" | "saving" | "uploading" | "removing";

// --------------------------------------------------
// HELPERS
// --------------------------------------------------

function getErrorMessage(err: unknown): string {
  if (
    typeof err === "object" &&
    err !== null &&
    "message" in err &&
    typeof err.message === "string"
  ) {
    return err.message;
  }

  return errorMessage(err);
}

/**
 * Only returns a Storage object path if the URL belongs
 * to this project's avatars bucket and user's folder.
 */
function getOwnAvatarPath(
  avatarUrl: string | null,
  userId: string
): string | null {
  if (!avatarUrl) return null;

  try {
    const configuredUrl = import.meta.env.VITE_SUPABASE_URL;

    if (!configuredUrl) return null;

    const url = new URL(avatarUrl);
    const expectedHost = new URL(configuredUrl).host;

    if (url.host !== expectedHost) return null;

    const markers = [
      "/storage/v1/object/public/avatars/",
      "/storage/v1/object/sign/avatars/",
    ];

    const marker = markers.find((item) =>
      url.pathname.includes(item)
    );

    if (!marker) return null;

    const path = decodeURIComponent(
      url.pathname.split(marker)[1] ?? ""
    );

    if (!path.startsWith(`${userId}/`)) return null;

    return path;
  } catch {
    return null;
  }
}

// --------------------------------------------------
// PROFILE PAGE
// --------------------------------------------------

export default function Profile() {
  const navigate = useNavigate();
  const { session, loading: authLoading } = useAuth();

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Profile state
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");

  // Loading and operations
  const [loading, setLoading] = useState(true);
  const [operation, setOperation] = useState<Operation>("idle");

  // Feedback
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Avatar state
  const [avatarPreview, setAvatarPreview] = useState("");
  const [avatarLoadFailed, setAvatarLoadFailed] = useState(false);

  // Enlarged avatar modal
  const [showAvatarModal, setShowAvatarModal] = useState(false);

  const busy = operation !== "idle";

  // --------------------------------------------------
  // LOAD PROFILE
  // --------------------------------------------------

  const refreshProfile = useCallback(async (): Promise<UserProfile> => {
    const { data } = await api.get<UserProfile>("/me");

    setProfile(data);
    setFullName(data.full_name ?? "");
    setPhone(data.phone ?? "");

    return data;
  }, []);

  useEffect(() => {
    if (authLoading) return;

    if (!session) {
      navigate("/login", { replace: true });
      return;
    }

    let active = true;

    async function loadProfile() {
      setLoading(true);
      setError("");

      try {
        const { data } = await api.get<UserProfile>("/me");

        if (!active) return;

        setProfile(data);
        setFullName(data.full_name ?? "");
        setPhone(data.phone ?? "");
      } catch (err) {
        if (active) {
          setError(getErrorMessage(err));
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadProfile();

    return () => {
      active = false;
    };
  }, [session, authLoading, navigate]);

  // --------------------------------------------------
  // AVATAR PREVIEW CLEANUP
  // --------------------------------------------------

  useEffect(() => {
    return () => {
      if (avatarPreview) {
        URL.revokeObjectURL(avatarPreview);
      }
    };
  }, [avatarPreview]);

  const avatarUrl =
    avatarPreview || profile?.avatar_url || "";

  useEffect(() => {
    setAvatarLoadFailed(false);
  }, [avatarUrl]);

  const showImage = Boolean(avatarUrl) && !avatarLoadFailed;

  // --------------------------------------------------
  // CLOSE MODAL WITH ESCAPE
  // --------------------------------------------------

  useEffect(() => {
    if (!showAvatarModal) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setShowAvatarModal(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [showAvatarModal]);

  // --------------------------------------------------
  // SAVE PROFILE DETAILS
  // --------------------------------------------------

  const handleSave = async (
    event: FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();

    if (busy) return;

    setError("");
    setSuccess("");

    const cleanName = fullName.trim();
    const cleanPhone = phone.trim();

    if (!cleanName) {
      setError("Please enter your full name.");
      return;
    }

    if (cleanName.length > 200) {
      setError("Your name cannot exceed 200 characters.");
      return;
    }

    if (
      cleanPhone &&
      !/^\+?[\d\s()-]{7,20}$/.test(cleanPhone)
    ) {
      setError("Please enter a valid phone number.");
      return;
    }

    setOperation("saving");

    try {
      await api.patch("/me", {
        full_name: cleanName,
        phone: cleanPhone || null,
      });

      const latestProfile = await refreshProfile();

      if (
        latestProfile.full_name !== cleanName ||
        (latestProfile.phone ?? null) !== (cleanPhone || null)
      ) {
        throw new Error(
          "Your changes were not reflected in the latest profile data. Please try again."
        );
      }

      setSuccess("Your profile has been updated successfully.");
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setOperation("idle");
    }
  };

  // --------------------------------------------------
  // UPLOAD / REPLACE PROFILE PICTURE
  // --------------------------------------------------

  const handleAvatarChange = async (
    event: ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];

    // Allow selecting the same image again.
    event.target.value = "";

    if (!file || !session || !profile || busy) return;

    setError("");
    setSuccess("");

    if (
      !ALLOWED_IMAGE_TYPES.includes(
        file.type as (typeof ALLOWED_IMAGE_TYPES)[number]
      )
    ) {
      setError("Please upload a JPG, PNG or WebP image.");
      return;
    }

    if (file.size > MAX_AVATAR_SIZE) {
      setError("Profile picture must be smaller than 2 MB.");
      return;
    }

    const extension = EXTENSION_BY_TYPE[file.type];

    if (!extension) {
      setError("Unsupported image format.");
      return;
    }

    const filePath =
      `${session.user.id}/avatar-${crypto.randomUUID()}.${extension}`;

    const previousAvatarUrl = profile.avatar_url;
    const previewUrl = URL.createObjectURL(file);

    setAvatarPreview(previewUrl);
    setOperation("uploading");

    let uploaded = false;
    let profileUpdated = false;

    try {
      // Verify authenticated Supabase session.
      const {
        data: authData,
        error: authError,
      } = await supabase.auth.getSession();

      if (authError) throw authError;

      if (
        !authData.session ||
        authData.session.user.id !== session.user.id
      ) {
        throw new Error(
          "Your session has expired. Please log in again."
        );
      }

      // Upload new image.
      const { error: uploadError } = await supabase.storage
        .from(AVATAR_BUCKET)
        .upload(filePath, file, {
          cacheControl: "3600",
          upsert: false,
          contentType: file.type,
        });

      if (uploadError) {
        throw new Error(
          `Image upload failed: ${uploadError.message}`
        );
      }

      uploaded = true;

      // Generate public URL.
      const {
        data: { publicUrl },
      } = supabase.storage
        .from(AVATAR_BUCKET)
        .getPublicUrl(filePath);

      if (!publicUrl) {
        throw new Error("Could not generate the image URL.");
      }

      // Save image URL in backend.
      await api.patch("/me", {
        avatar_url: publicUrl,
      });

      // Verify persisted profile.
      const latestProfile = await refreshProfile();

      if (latestProfile.avatar_url !== publicUrl) {
        throw new Error(
          "The image was uploaded, but its URL was not saved correctly."
        );
      }

      profileUpdated = true;

      setAvatarPreview("");
      setSuccess("Profile picture updated successfully.");

      // Delete previous image only after the replacement is saved.
      const previousPath = getOwnAvatarPath(
        previousAvatarUrl,
        session.user.id
      );

      if (previousPath && previousPath !== filePath) {
        const { error: cleanupError } = await supabase.storage
          .from(AVATAR_BUCKET)
          .remove([previousPath]);

        if (cleanupError) {
          console.warn(
            "Previous profile picture could not be deleted:",
            cleanupError.message
          );
        }
      }
    } catch (err) {
      setAvatarPreview("");

      // Roll back newly uploaded image if profile update failed.
      if (uploaded && !profileUpdated) {
        const { error: cleanupError } = await supabase.storage
          .from(AVATAR_BUCKET)
          .remove([filePath]);

        if (cleanupError) {
          console.error(
            "Uploaded image cleanup failed:",
            cleanupError.message
          );
        }
      }

      setError(getErrorMessage(err));
    } finally {
      setOperation("idle");
    }
  };

  // --------------------------------------------------
  // REMOVE PROFILE PICTURE
  // --------------------------------------------------

  const handleRemoveAvatar = async () => {
    if (!profile?.avatar_url || !session || busy) return;

    const confirmed = window.confirm(
      "Are you sure you want to remove your profile picture? Your default profile icon will be displayed."
    );

    if (!confirmed) return;

    setError("");
    setSuccess("");
    setOperation("removing");

    try {
      const previousPath = getOwnAvatarPath(
        profile.avatar_url,
        session.user.id
      );

      // Remove image reference from backend first.
      await api.patch("/me", {
        avatar_url: null,
      });

      // Verify the updated profile.
      const latestProfile = await refreshProfile();

      if (latestProfile.avatar_url !== null) {
        throw new Error(
          "The profile picture URL could not be removed from your account."
        );
      }

      setAvatarPreview("");
      setAvatarLoadFailed(false);

      // Delete old Storage object.
      if (previousPath) {
        const { error: deleteError } = await supabase.storage
          .from(AVATAR_BUCKET)
          .remove([previousPath]);

        if (deleteError) {
          console.error(
            "Storage cleanup failed:",
            deleteError.message
          );

          setSuccess(
            "Your profile picture has been removed from your account, but the old file could not be deleted from storage."
          );

          return;
        }
      }

      setSuccess("Profile picture removed successfully.");
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setOperation("idle");
    }
  };

  // --------------------------------------------------
  // RESET FORM
  // --------------------------------------------------

  const handleCancel = () => {
    if (!profile || busy) return;

    setFullName(profile.full_name ?? "");
    setPhone(profile.phone ?? "");
    setError("");
    setSuccess("");
  };

  // --------------------------------------------------
  // LOADING
  // --------------------------------------------------

  if (authLoading || loading) {
    return (
      <main className="container-page py-16">
        <Spinner />
      </main>
    );
  }

  if (!session) return null;

  // --------------------------------------------------
  // RENDER
  // --------------------------------------------------

  return (
    <main className="container-page py-10 md:py-14">

      {/* PAGE HEADING */}
      <div className="mb-8">
        <p className="text-sm font-medium text-primary">
          Account settings
        </p>

        <h1 className="mt-2 text-3xl font-bold">
          My Profile
        </h1>

        <p className="mt-2 text-sm text-ink-muted">
          Manage your personal information and profile picture.
        </p>
      </div>

      <div className="grid gap-8 lg:grid-cols-[280px_minmax(0,1fr)]">

        {/* PROFILE SUMMARY */}
        <aside className="h-fit rounded-xl border border-line bg-surface p-6">
          <div className="flex flex-col items-center text-center">

            {/* AVATAR */}
            <div className="relative">

              {/* CLICK TO ENLARGE */}
              <button
                type="button"
                onClick={() => setShowAvatarModal(true)}
                aria-label="View enlarged profile picture"
                title="View profile picture"
                className="flex h-28 w-28 cursor-zoom-in items-center justify-center overflow-hidden rounded-full border border-line bg-primary/10 text-primary focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
              >
                {showImage ? (
                  <img
                    src={avatarUrl}
                    alt="Profile picture"
                    className="h-full w-full object-cover"
                    onError={() => setAvatarLoadFailed(true)}
                  />
                ) : (
                  <UserRound
                    size={46}
                    strokeWidth={1.5}
                    aria-label="Default profile icon"
                  />
                )}
              </button>

              {/* CAMERA BUTTON */}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={busy}
                aria-label="Upload profile picture"
                title="Change profile picture"
                className="absolute bottom-0 right-0 flex h-10 w-10 items-center justify-center rounded-full border-2 border-bg bg-primary text-white shadow-sm transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {operation === "uploading" ? (
                  <LoaderCircle
                    size={18}
                    className="animate-spin"
                  />
                ) : (
                  <Camera size={18} />
                )}
              </button>
            </div>

            {/* FILE INPUT */}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={handleAvatarChange}
              disabled={busy}
            />

            <h2 className="mt-4 text-lg font-semibold">
              {profile?.full_name || "Your name"}
            </h2>

            <p className="mt-1 break-all text-sm text-ink-muted">
              {profile?.email}
            </p>

            <p className="mt-4 text-xs text-ink-muted">
              JPG, PNG or WebP
              <br />
              Maximum file size: 2 MB
            </p>

            {/* UPLOAD STATUS */}
            {operation === "uploading" && (
              <p
                className="mt-3 flex items-center gap-2 text-sm text-primary"
                role="status"
              >
                <LoaderCircle
                  size={15}
                  className="animate-spin"
                />
                Uploading picture...
              </p>
            )}

            {/* REMOVE PROFILE PICTURE */}
            {profile?.avatar_url && (
              <button
                type="button"
                onClick={handleRemoveAvatar}
                disabled={busy}
                className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-red-600 transition-colors hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {operation === "removing" ? (
                  <LoaderCircle
                    size={15}
                    className="animate-spin"
                  />
                ) : (
                  <Trash2 size={15} />
                )}

                {operation === "removing"
                  ? "Removing picture..."
                  : "Remove profile picture"}
              </button>
            )}

            {!profile?.avatar_url && !avatarPreview && (
              <p className="mt-3 text-xs text-ink-muted">
                No profile picture uploaded.
              </p>
            )}
          </div>

          {/* NAVIGATION */}
          <div className="mt-6 border-t border-line pt-5">
            <Link
              to="/dashboard"
              className="flex items-center gap-2 text-sm text-ink-muted transition-colors hover:text-primary"
            >
              <UserRound size={18} />
              My Learning
            </Link>
          </div>
        </aside>

        {/* PERSONAL INFORMATION */}
        <section className="rounded-xl border border-line bg-surface p-5 sm:p-8">

          <div className="border-b border-line pb-5">
            <h2 className="text-xl font-semibold">
              Personal Information
            </h2>

            <p className="mt-2 text-sm text-ink-muted">
              Update your account details below.
            </p>
          </div>

          <form
            className="mt-6 space-y-5"
            onSubmit={handleSave}
            noValidate
          >

            {/* FULL NAME */}
            <div>
              <label
                htmlFor="profile-name"
                className="mb-2 block text-sm font-medium"
              >
                Full name
              </label>

              <input
                id="profile-name"
                type="text"
                value={fullName}
                onChange={(event) =>
                  setFullName(event.target.value)
                }
                maxLength={200}
                autoComplete="name"
                placeholder="Enter your full name"
                className="input w-full"
                disabled={busy}
                required
              />

              <p className="mt-1 text-xs text-ink-muted">
                Maximum 200 characters.
              </p>
            </div>

            {/* EMAIL */}
            <div>
              <label
                htmlFor="profile-email"
                className="mb-2 block text-sm font-medium"
              >
                Email address
              </label>

              <input
                id="profile-email"
                type="email"
                value={profile?.email ?? ""}
                readOnly
                className="input w-full cursor-not-allowed bg-surface-muted"
              />

              <p className="mt-2 text-xs text-ink-muted">
                Your registered email address cannot be edited here.
              </p>
            </div>

            {/* PHONE */}
            <div>
              <label
                htmlFor="profile-phone"
                className="mb-2 block text-sm font-medium"
              >
                Phone number
              </label>

              <input
                id="profile-phone"
                type="tel"
                value={phone}
                onChange={(event) =>
                  setPhone(event.target.value)
                }
                maxLength={30}
                autoComplete="tel"
                placeholder="Enter your phone number"
                className="input w-full"
                disabled={busy}
              />

              <p className="mt-1 text-xs text-ink-muted">
                Include your country code if applicable.
              </p>
            </div>

            {/* ERROR */}
            {error && (
              <div role="alert" aria-live="assertive">
                <ErrorNote message={error} />
              </div>
            )}

            {/* SUCCESS */}
            {success && (
              <div
                className="flex items-start gap-2 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700"
                role="status"
                aria-live="polite"
              >
                <Check
                  size={17}
                  className="mt-0.5 shrink-0"
                />
                <span>{success}</span>
              </div>
            )}

            {/* FORM ACTIONS */}
            <div className="flex flex-wrap items-center gap-3 pt-2">

              <button
                type="submit"
                disabled={busy}
                className="btn-primary inline-flex items-center justify-center gap-2 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {operation === "saving" ? (
                  <>
                    <LoaderCircle
                      size={17}
                      className="animate-spin"
                    />
                    Saving changes...
                  </>
                ) : (
                  "Save changes"
                )}
              </button>

              <button
                type="button"
                onClick={handleCancel}
                disabled={busy}
                className="btn-outline inline-flex items-center justify-center gap-2 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <X size={16} />
                Reset changes
              </button>

            </div>
          </form>
        </section>
      </div>

      {/* --------------------------------------------------
          ENLARGED PROFILE PICTURE MODAL
      -------------------------------------------------- */}

      {showAvatarModal && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setShowAvatarModal(false)}
          role="presentation"
        >
          <div
            className="relative w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-2xl"
            role="dialog"
            aria-modal="true"
            aria-label="Profile picture preview"
            onClick={(event) => event.stopPropagation()}
          >
            {/* CLOSE BUTTON */}
            <button
              type="button"
              onClick={() => setShowAvatarModal(false)}
              aria-label="Close profile picture preview"
              title="Close"
              className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-surface-muted text-ink transition-colors hover:bg-primary hover:text-white focus:outline-none focus:ring-2 focus:ring-primary"
            >
              <X size={21} />
            </button>

            {/* MODAL HEADING */}
            <h2 className="mb-6 pr-10 text-center text-xl font-semibold">
              Profile picture
            </h2>

            {/* LARGE AVATAR */}
            <div className="mx-auto flex aspect-square w-full max-w-[300px] items-center justify-center overflow-hidden rounded-full border border-line bg-primary/10 text-primary">
              {showImage ? (
                <img
                  src={avatarUrl}
                  alt="Enlarged profile picture"
                  className="h-full w-full object-cover"
                />
              ) : (
                <UserRound
                  size={110}
                  strokeWidth={1.2}
                />
              )}
            </div>

            {/* USER DETAILS */}
            <h3 className="mt-6 text-center text-lg font-semibold">
              {profile?.full_name || "Your name"}
            </h3>

            <p className="mt-1 break-all text-center text-sm text-ink-muted">
              {profile?.email}
            </p>

            {/* CLOSE ACTION */}
            <button
              type="button"
              onClick={() => setShowAvatarModal(false)}
              className="btn-primary mt-6 w-full"
            >
              Close preview
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
