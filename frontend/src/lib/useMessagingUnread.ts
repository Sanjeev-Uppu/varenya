
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";
import { useAuth } from "../features/auth/AuthContext";
import type { UnreadCount } from "./messaging";

const emptyCounts: UnreadCount = {
  unread_messages: 0,
  unread_notifications: 0,
};

export function useMessagingUnread() {
  const { session } = useAuth();

  const [counts, setCounts] = useState<UnreadCount>(emptyCounts);
  const [loading, setLoading] = useState(false);

  const requestInProgress = useRef(false);
  const accessToken = session?.access_token;

  const refresh = useCallback(async () => {
    if (!accessToken) {
      setCounts(emptyCounts);
      return;
    }

    // Prevent overlapping unread-count requests.
    if (requestInProgress.current) return;

    requestInProgress.current = true;
    setLoading(true);

    try {
      const response = await api.get<UnreadCount>(
        "/messages/unread-count"
      );

      setCounts({
        unread_messages: response.data.unread_messages ?? 0,
        unread_notifications: response.data.unread_notifications ?? 0,
      });
    } catch {
      // Retain the last successful counts on temporary errors.
    } finally {
      requestInProgress.current = false;
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    if (!accessToken) {
      setCounts(emptyCounts);
      return;
    }

    void refresh();

    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void refresh();
      }
    }, 15000);

    const onFocus = () => {
      void refresh();
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void refresh();
      }
    };

    window.addEventListener("focus", onFocus);
    document.addEventListener(
      "visibilitychange",
      onVisibilityChange
    );

    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener(
        "visibilitychange",
        onVisibilityChange
      );
    };
  }, [accessToken, refresh]);

  return {
    counts,
    refresh,
    loading,
  };
}
