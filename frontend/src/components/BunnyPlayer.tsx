
import { useCallback, useEffect, useRef, useState } from "react";
import { api, errorMessage } from "../lib/api";

interface BunnyPlayerProps {
  lessonId: string;
  initialPosition?: number;
}

interface PlaybackResponse {
  playback_url: string;
  expires: number;
  expires_in: number;
}

interface PlayerJsEvent {
  seconds?: number;
  duration?: number;
}

interface BunnyPlayerInstance {
  on: (event: string, callback: (data?: unknown) => void) => void;
  off?: (event: string, callback: (data?: unknown) => void) => void;
  setCurrentTime: (seconds: number) => void;
  getCurrentTime: () => number;
  play?: () => void;
  pause?: () => void;
}

declare global {
  interface Window {
    playerjs?: {
      Player: new (iframe: HTMLIFrameElement) => BunnyPlayerInstance;
    };
  }
}

// --------------------------------------------------
// BUNNY PLAYER.JS SCRIPT LOADER
// --------------------------------------------------

let playerJsPromise: Promise<void> | null = null;

function loadPlayerJs(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Player is unavailable."));
  }

  if (window.playerjs?.Player) {
    return Promise.resolve();
  }

  if (playerJsPromise) {
    return playerJsPromise;
  }

  playerJsPromise = new Promise<void>((resolve, reject) => {
    const scriptUrl =
      "https://assets.mediadelivery.net/playerjs/player-0.1.0.min.js";

    let script = document.querySelector<HTMLScriptElement>(
      `script[src="${scriptUrl}"]`
    );

    const handleLoad = () => {
      if (window.playerjs?.Player) {
        resolve();
      } else {
        playerJsPromise = null;
        reject(new Error("Unable to initialize the video player."));
      }
    };

    const handleError = () => {
      playerJsPromise = null;
      reject(new Error("Unable to load the video player."));
    };

    if (script) {
      if (window.playerjs?.Player) {
        resolve();
        return;
      }

      // If an old script element exists without the Player.js API,
      // replace it so the load event can fire again.
      script.remove();
    }

    script = document.createElement("script");
    script.src = scriptUrl;
    script.async = true;

    script.addEventListener("load", handleLoad, { once: true });
    script.addEventListener("error", handleError, { once: true });

    document.head.appendChild(script);
  });

  return playerJsPromise;
}

// --------------------------------------------------
// PLAYER EVENT PARSER
// --------------------------------------------------

function parsePlayerTime(data: unknown): number | null {
  let parsed = data;

  if (typeof parsed === "string") {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      return null;
    }
  }

  if (
    typeof parsed === "object" &&
    parsed !== null &&
    "seconds" in parsed
  ) {
    const seconds = Number(
      (parsed as PlayerJsEvent).seconds
    );

    if (Number.isFinite(seconds) && seconds >= 0) {
      return seconds;
    }
  }

  return null;
}

// --------------------------------------------------
// BUNNY PLAYER COMPONENT
// --------------------------------------------------

export default function BunnyPlayer({
  lessonId,
  initialPosition = 0,
}: BunnyPlayerProps) {
  const [playbackUrl, setPlaybackUrl] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const playerRef = useRef<BunnyPlayerInstance | null>(null);

  const latestPositionRef = useRef(0);
  const lastSavedPositionRef = useRef(-1);
  const lastSaveTimeRef = useRef(0);
  const completedRef = useRef(false);
  const savingRef = useRef(false);

  const pendingSaveRef = useRef<{
    position: number;
    completed: boolean;
  } | null>(null);

  // ------------------------------------------------
  // SAVE LESSON PROGRESS
  // ------------------------------------------------

  const saveProgress = useCallback(
    async (position: number, completed = false) => {
      if (!lessonId || !Number.isFinite(position)) {
        return;
      }

      const safePosition = Math.max(
        0,
        Math.floor(position)
      );

      latestPositionRef.current = safePosition;

      if (completed) {
        completedRef.current = true;
      }

      pendingSaveRef.current = {
        position: safePosition,
        completed: completedRef.current,
      };

      // Prevent overlapping progress requests.
      if (savingRef.current) {
        return;
      }

      savingRef.current = true;

      try {
        while (pendingSaveRef.current) {
          const nextSave = pendingSaveRef.current;

          pendingSaveRef.current = null;

          await api.put(
            `/me/lessons/${encodeURIComponent(lessonId)}/progress`,
            {
              position_seconds: nextSave.position,
              completed: nextSave.completed,
            }
          );

          lastSavedPositionRef.current = nextSave.position;
          lastSaveTimeRef.current = Date.now();
        }
      } catch (err) {
        // Keep the latest position for the next save attempt.
        if (!pendingSaveRef.current) {
          pendingSaveRef.current = {
            position: latestPositionRef.current,
            completed: completedRef.current,
          };
        }

        console.error(
          "Unable to save lesson progress:",
          err
        );
      } finally {
        savingRef.current = false;
      }
    },
    [lessonId]
  );

  // ------------------------------------------------
  // LOAD SIGNED PLAYBACK URL
  // ------------------------------------------------

  useEffect(() => {
    let cancelled = false;

    async function loadPlayback() {
      setLoading(true);
      setError("");
      setPlaybackUrl("");

      try {
        const response = await api.get<PlaybackResponse>(
          `/lessons/${encodeURIComponent(lessonId)}/playback`
        );

        if (!response.data?.playback_url) {
          throw new Error(
            "Video playback URL was not returned."
          );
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

    if (!lessonId) {
      setError("Lesson ID is missing.");
      setLoading(false);
      return;
    }

    latestPositionRef.current = Math.max(
      0,
      Math.floor(initialPosition || 0)
    );

    lastSavedPositionRef.current = -1;
    lastSaveTimeRef.current = 0;
    completedRef.current = false;
    pendingSaveRef.current = null;

    void loadPlayback();

    return () => {
      cancelled = true;
    };
  }, [lessonId, initialPosition]);

  // ------------------------------------------------
  // INITIALIZE BUNNY PLAYER.JS
  // ------------------------------------------------

  useEffect(() => {
    if (!playbackUrl || !iframeRef.current) {
      return;
    }

    let cancelled = false;
    let player: BunnyPlayerInstance | null = null;

    // ----------------------------------------------
    // VIDEO TIME UPDATE
    // ----------------------------------------------

    const handleTimeUpdate = (data?: unknown) => {
      if (cancelled) return;

      let position = parsePlayerTime(data);

      if (position === null) {
        try {
          position = player?.getCurrentTime() ?? null;
        } catch {
          position = null;
        }
      }

      if (
        position === null ||
        !Number.isFinite(position)
      ) {
        return;
      }

      latestPositionRef.current = Math.max(
        0,
        Math.floor(position)
      );

      // Save approximately every 10 seconds.
      if (
        Date.now() - lastSaveTimeRef.current >= 10000 &&
        latestPositionRef.current !==
          lastSavedPositionRef.current
      ) {
        void saveProgress(latestPositionRef.current);
      }
    };

    // ----------------------------------------------
    // VIDEO PAUSE
    // ----------------------------------------------

    const handlePause = () => {
      if (cancelled) return;

      try {
        const position = player?.getCurrentTime();

        if (
          typeof position === "number" &&
          Number.isFinite(position)
        ) {
          void saveProgress(position);
        } else {
          void saveProgress(latestPositionRef.current);
        }
      } catch {
        void saveProgress(latestPositionRef.current);
      }
    };

    // ----------------------------------------------
    // VIDEO COMPLETED
    // ----------------------------------------------

    const handleEnded = () => {
      if (cancelled) return;

      void saveProgress(
        latestPositionRef.current,
        true
      );
    };

    // ----------------------------------------------
    // INITIALIZE PLAYER
    // ----------------------------------------------

    async function initializePlayer() {
      try {
        await loadPlayerJs();

        if (
          cancelled ||
          !iframeRef.current ||
          !window.playerjs?.Player
        ) {
          return;
        }

        player = new window.playerjs.Player(
          iframeRef.current
        );

        playerRef.current = player;

        player.on("ready", () => {
          if (cancelled) return;

          const resumePosition = Math.max(
            0,
            Math.floor(latestPositionRef.current)
          );

          if (resumePosition > 0) {
            try {
              player?.setCurrentTime(resumePosition);
            } catch (err) {
              console.error(
                "Unable to restore video position:",
                err
              );
            }
          }
        });

        player.on("timeupdate", handleTimeUpdate);
        player.on("pause", handlePause);
        player.on("ended", handleEnded);
      } catch (err) {
        if (!cancelled) {
          console.error(
            "Bunny player initialization failed:",
            err
          );
        }
      }
    }

    void initializePlayer();

    // ----------------------------------------------
    // SAFE CLEANUP
    // ----------------------------------------------

    return () => {
      cancelled = true;

      // IMPORTANT:
      // Do not call player.off() here.
      //
      // Bunny Player.js can lose its iframe reference
      // during React unmounting. Calling off() after
      // that can throw:
      // Cannot read properties of null (reading 'postMessage')
      //
      // The iframe is removed by React, and the event
      // handlers above ignore callbacks after cleanup.

      if (playerRef.current === player) {
        playerRef.current = null;
      }

      // Best-effort final progress save.
      try {
        const position = player?.getCurrentTime();

        if (
          typeof position === "number" &&
          Number.isFinite(position)
        ) {
          void saveProgress(position);
        } else {
          void saveProgress(
            latestPositionRef.current
          );
        }
      } catch {
        void saveProgress(
          latestPositionRef.current
        );
      }

      player = null;
    };
  }, [playbackUrl, saveProgress]);

  // ------------------------------------------------
  // LOADING STATE
  // ------------------------------------------------

  if (loading) {
    return (
      <div className="flex aspect-video w-full items-center justify-center rounded-xl bg-black text-sm text-white">
        Loading lesson video...
      </div>
    );
  }

  // ------------------------------------------------
  // ERROR STATE
  // ------------------------------------------------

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

  // ------------------------------------------------
  // UNAVAILABLE STATE
  // ------------------------------------------------

  if (!playbackUrl) {
    return (
      <div className="flex aspect-video w-full items-center justify-center rounded-xl bg-surface-secondary text-sm text-ink-muted">
        Video is currently unavailable.
      </div>
    );
  }

  // ------------------------------------------------
  // VIDEO PLAYER
  // ------------------------------------------------

  return (
    <div className="w-full overflow-hidden rounded-xl bg-black shadow-sm">
      <iframe
        ref={iframeRef}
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
