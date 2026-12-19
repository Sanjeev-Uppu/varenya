
import { useCallback, useEffect, useState } from "react";
import { Bell, CheckCheck, RefreshCw } from "lucide-react";
import { Link } from "react-router-dom";
import { api, errorMessage } from "../lib/api";
import type { ApiPage, Notification } from "../lib/messaging";
import { useAuth } from "../features/auth/AuthContext";
import { useFetch } from "../lib/hooks";
import { useMessagingUnread } from "../lib/useMessagingUnread";

interface CurrentProfile {
  roles: string[];
}

export default function Notifications() {
  const { session } = useAuth();

  const { data: profile } = useFetch<CurrentProfile>(
    session ? "/me" : ""
  );

  const { refresh: refreshUnread } = useMessagingUnread();

  const isAdmin =
    profile?.roles?.includes("admin") ||
    profile?.roles?.includes("super_admin");

  const [items, setItems] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updating, setUpdating] = useState(false);
  const [markingIds, setMarkingIds] = useState<string[]>([]);

  // Load notifications belonging to the authenticated user.
  const load = useCallback(async () => {
    setError("");

    try {
      const response = await api.get<ApiPage<Notification>>(
        "/messages/notifications"
      );

      setItems(response.data.items);
      await refreshUnread();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [refreshUnread]);

  useEffect(() => {
    void load();
  }, [load]);

  // Mark an individual notification as read.
  async function markRead(id: string) {
    const notification = items.find((item) => item.id === id);

    if (!notification || notification.read_at || markingIds.includes(id)) {
      return;
    }

    setMarkingIds((current) => [...current, id]);

    try {
      const response = await api.patch<Notification>(
        `/messages/notifications/${id}/read`
      );

      setItems((current) =>
        current.map((item) =>
          item.id === id ? response.data : item
        )
      );

      await refreshUnread();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setMarkingIds((current) =>
        current.filter((itemId) => itemId !== id)
      );
    }
  }

  // Mark every notification as read.
  async function markAllRead() {
    if (updating || unreadCount === 0) return;

    setUpdating(true);
    setError("");

    try {
      await api.patch("/messages/notifications/read-all");
      await load();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setUpdating(false);
    }
  }

  const unreadCount = items.filter(
    (item) => !item.read_at
  ).length;

  function getDestination(item: Notification) {
    if (!item.conversation_id) return null;

    return isAdmin
      ? `/admin/messages?conversation=${encodeURIComponent(
          item.conversation_id
        )}`
      : `/messages?conversation=${encodeURIComponent(
          item.conversation_id
        )}`;
  }

  return (
    <section className="container-page py-8 md:py-12">

      {/* Page heading */}
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-primary">
            YOUR ACCOUNT
          </p>

          <h1 className="mt-1 text-3xl font-semibold">
            Notifications
          </h1>

          <p className="mt-2 text-sm text-ink-muted">
            Updates about queries and replies.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void load();
            }}
            disabled={loading}
            className="btn-outline inline-flex items-center gap-2"
          >
            <RefreshCw
              size={16}
              className={loading ? "animate-spin" : ""}
            />
            Refresh
          </button>

          <button
            type="button"
            onClick={() => void markAllRead()}
            disabled={updating || unreadCount === 0}
            className="btn-primary inline-flex items-center gap-2"
          >
            <CheckCheck size={16} />
            {updating ? "Updating..." : "Mark all read"}
          </button>
        </div>
      </div>

      {/* Error message */}
      {error && (
        <div className="mb-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Notification panel */}
      <div className="overflow-hidden rounded-xl border border-line bg-surface">

        <div className="flex items-center justify-between border-b border-line p-5">
          <h2 className="font-semibold">
            Recent notifications
          </h2>

          <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
            {unreadCount} unread
          </span>
        </div>

        {loading ? (
          <p className="p-8 text-center text-sm text-ink-muted">
            Loading notifications...
          </p>
        ) : items.length === 0 ? (
          <div className="p-12 text-center">
            <Bell
              size={34}
              className="mx-auto text-ink-muted"
            />

            <h3 className="mt-4 font-semibold">
              You're all caught up
            </h3>

            <p className="mt-2 text-sm text-ink-muted">
              New query updates will appear here.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-line">

            {items.map((item) => {
              const destination = getDestination(item);
              const isMarking = markingIds.includes(item.id);

              return (
                <div
                  key={item.id}
                  className={`flex flex-col gap-4 p-5 sm:flex-row sm:items-start sm:justify-between ${
                    item.read_at ? "" : "bg-primary/[0.035]"
                  }`}
                >
                  <div className="flex min-w-0 gap-3">

                    <div className="mt-1 shrink-0 rounded-full bg-primary/10 p-2 text-primary">
                      <Bell size={17} />
                    </div>

                    <div className="min-w-0">

                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-semibold">
                          {item.title}
                        </h3>

                        {!item.read_at && (
                          <span
                            className="h-2 w-2 rounded-full bg-primary"
                            aria-label="Unread notification"
                          />
                        )}
                      </div>

                      <p className="mt-1 text-sm leading-6 text-ink-muted">
                        {item.body}
                      </p>

                      <p className="mt-2 text-xs text-ink-muted">
                        {new Date(
                          item.created_at
                        ).toLocaleString()}
                      </p>

                      {destination && (
                        <Link
                          to={destination}
                          onClick={() => {
                            if (!item.read_at) {
                              void markRead(item.id);
                            }
                          }}
                          className="mt-2 inline-block text-sm font-medium text-primary hover:underline"
                        >
                          Open query
                        </Link>
                      )}
                    </div>
                  </div>

                  {!item.read_at && (
                    <button
                      type="button"
                      disabled={isMarking}
                      onClick={() => void markRead(item.id)}
                      className="self-start text-sm font-medium text-primary hover:underline disabled:opacity-50"
                    >
                      {isMarking ? "Updating..." : "Mark as read"}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
