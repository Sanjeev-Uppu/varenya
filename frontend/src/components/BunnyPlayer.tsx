
import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { errorMessage } from "../lib/api";

interface BunnyPlayerProps {
  lessonId: string;
}

interface PlaybackResponse {
  playback_url: string;
  expires: number;
  expires_in: number;
}

export default function BunnyPlayer({ lessonId }: BunnyPlayerProps) {
  const [playbackUrl, setPlaybackUrl] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function loadPlayback() {
      setLoading(true);
      setError("");
      setPlaybackUrl("");

      try {
        const response = await api.get<PlaybackResponse>(
          `/me/lessons/${encodeURIComponent(lessonId)}/playback`
        );

        if (!response.data?.playback_url) {
          throw new Error("Video playback URL was not returned.");
        }

        if (!cancelled) {
          setPlaybackUrl(response.data.playback_url);
        }
      } catch (err) {
        if (!cancelled) {
          setError(errorMessage(err));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    if (lessonId) {
      loadPlayback();
    } else {
      setError("Lesson ID is missing.");
      setLoading(false);
    }

    return () => {
      cancelled = true;
    };
  }, [lessonId]);

  if (loading) {
    return (
      <div className="flex aspect-video w-full items-center justify-center rounded-xl bg-black text-sm text-white">
        Loading lesson video...
      </div>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className="flex aspect-video w-full flex-col items-center justify-center gap-3 rounded-xl bg-surface-secondary p-6 text-center"
      >
        <p className="font-medium text-ink">
          Unable to play this lesson
        </p>
        <p className="max-w-lg text-sm text-ink-muted">
          {error}
        </p>
      </div>
    );
  }

  if (!playbackUrl) {
    return (
      <div className="flex aspect-video w-full items-center justify-center rounded-xl bg-surface-secondary text-sm text-ink-muted">
        Video is currently unavailable.
      </div>
    );
  }

  return (
    <div className="w-full overflow-hidden rounded-xl bg-black shadow-sm">
      <iframe
        key={lessonId}
        src={playbackUrl}
        title="Course lesson video"
        className="block aspect-video w-full border-0"
        allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen"
        allowFullScreen
        loading="eager"
        referrerPolicy="strict-origin-when-cross-origin"
      />
    </div>
  );
}
