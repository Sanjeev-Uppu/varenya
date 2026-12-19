
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import {
  MessageSquare,
  RefreshCw,
  Send,
  CheckCircle2,
  RotateCcw,
  Search,
  User,
} from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { api, errorMessage } from "../lib/api";
import type {
  ApiPage,
  Conversation,
  Message,
} from "../lib/messaging";
import { useAuth } from "../features/auth/AuthContext";
import { useMessagingUnread } from "../lib/useMessagingUnread";

type ConversationFilter = "open" | "resolved" | "all";

function getInitials(name?: string | null) {
  if (!name?.trim()) return "ST";

  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
}

function formatMessageTime(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  return date.toLocaleString([], {
    dateStyle: "short",
    timeStyle: "short",
  });
}

export default function AdminMessages() {
  const { session } = useAuth();
  const adminId = session?.user?.id;

  const [searchParams, setSearchParams] = useSearchParams();
  const { refresh: refreshUnread } = useMessagingUnread();

  const [items, setItems] = useState<Conversation[]>([]);
  const [selected, setSelected] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);

  const [filter, setFilter] = useState<ConversationFilter>("open");
  const [search, setSearch] = useState("");
  const [reply, setReply] = useState("");

  const [loading, setLoading] = useState(true);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const [error, setError] = useState("");

  const loadConversations = useCallback(async () => {
    setError("");

    try {
      const params =
        filter === "all" ? {} : { status: filter };

      const response = await api.get<ApiPage<Conversation>>(
        "/admin/messages/conversations",
        { params }
      );

      setItems(response.data.items);

      setSelected((current) => {
        if (!current) return null;

        return (
          response.data.items.find(
            (item) => item.id === current.id
          ) ?? null
        );
      });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [filter]);

  const loadMessages = useCallback(
    async (id: string) => {
      setMessagesLoading(true);

      try {
        const response = await api.get<Message[]>(
          `/admin/messages/conversations/${id}/messages`
        );

        setMessages(response.data);
        await refreshUnread();
      } catch (e) {
        setError(errorMessage(e));
      } finally {
        setMessagesLoading(false);
      }
    },
    [refreshUnread]
  );

  // Load conversations whenever the selected filter changes.
  useEffect(() => {
    setLoading(true);
    void loadConversations();
  }, [loadConversations]);

  // Open a specific conversation from a notification link.
  useEffect(() => {
    const conversationId = searchParams.get("conversation");

    if (!conversationId || loading) return;

    const match = items.find(
      (item) => item.id === conversationId
    );

    if (match) {
      setSelected(match);
      setSearchParams({}, { replace: true });
      return;
    }

    // A notification may point to a resolved conversation
    // while the inbox is currently filtered to open queries.
    if (filter !== "all") {
      setFilter("all");
      return;
    }

    // Clear an invalid or unavailable conversation link.
    if (items.length > 0) {
      setSearchParams({}, { replace: true });
    }
  }, [
    searchParams,
    items,
    loading,
    filter,
    setSearchParams,
  ]);

  // Load messages whenever the selected conversation changes.
  useEffect(() => {
    if (selected?.id) {
      setMessages([]);
      void loadMessages(selected.id);
    } else {
      setMessages([]);
    }
  }, [selected?.id, loadMessages]);

  // Search by student name, email or query subject.
  const filteredItems = useMemo(() => {
    const value = search.trim().toLowerCase();

    if (!value) return items;

    return items.filter((item) => {
      return (
        item.subject.toLowerCase().includes(value) ||
        (item.student_name || "").toLowerCase().includes(value) ||
        (item.student_email || "").toLowerCase().includes(value) ||
        item.student_id.toLowerCase().includes(value)
      );
    });
  }, [items, search]);

  async function sendReply(e: FormEvent) {
    e.preventDefault();

    if (!selected || !reply.trim() || sending) return;

    setSending(true);
    setError("");

    try {
      await api.post(
        `/admin/messages/conversations/${selected.id}/messages`,
        { body: reply.trim() }
      );

      setReply("");

      await loadMessages(selected.id);
      await loadConversations();
      await refreshUnread();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSending(false);
    }
  }

  async function updateStatus(status: "open" | "resolved") {
    if (!selected || updatingStatus) return;

    setUpdatingStatus(true);
    setError("");

    try {
      const response = await api.patch<Conversation>(
        `/admin/messages/conversations/${selected.id}/status`,
        { status }
      );

      // Preserve student details if the status API response
      // contains only the standard Conversation fields.
      setSelected((current) =>
        current
          ? { ...current, ...response.data }
          : response.data
      );

      await loadConversations();
      await refreshUnread();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setUpdatingStatus(false);
    }
  }

  return (
    <section>
      {/* Page heading */}
      <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-widest text-primary">
            SUPPORT WORKSPACE
          </p>

          <h1 className="mt-1 text-2xl font-semibold">
            Student Queries
          </h1>

          <p className="mt-2 text-sm text-ink-muted">
            Manage student conversations and support requests.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            void loadConversations();
            if (selected) void loadMessages(selected.id);
            void refreshUnread();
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
      </div>

      {error && (
        <div className="mb-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Main inbox */}
      <div className="overflow-hidden rounded-xl border border-line bg-surface lg:grid lg:min-h-[650px] lg:grid-cols-[350px_minmax(0,1fr)]">

        {/* LEFT: Student conversation list */}
        <aside className="border-b border-line lg:border-b-0 lg:border-r">

          <div className="border-b border-line p-4">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-semibold">
                All Messages
              </h2>

              <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">
                {items.length}
              </span>
            </div>

            {/* Search */}
            <div className="relative mb-4">
              <Search
                size={16}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
              />

              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search students or queries..."
                className="input w-full pl-9"
              />
            </div>

            {/* Filters */}
            <div className="flex flex-wrap gap-2">
              {(
                ["open", "resolved", "all"] as const
              ).map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setFilter(value)}
                  className={`rounded-md px-3 py-2 text-xs font-semibold capitalize transition-colors ${
                    filter === value
                      ? "bg-primary text-white"
                      : "bg-bg text-ink-muted hover:text-primary"
                  }`}
                >
                  {value}
                </button>
              ))}
            </div>
          </div>

          {/* Conversation list */}
          {loading ? (
            <div className="p-5 text-sm text-ink-muted">
              Loading conversations...
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="p-8 text-center">
              <MessageSquare
                className="mx-auto text-ink-muted"
                size={30}
              />

              <p className="mt-3 text-sm font-medium">
                No conversations found
              </p>

              <p className="mt-1 text-xs text-ink-muted">
                {search
                  ? "Try another search term."
                  : "Student queries will appear here."}
              </p>
            </div>
          ) : (
            <div className="max-h-[560px] overflow-y-auto lg:max-h-[720px]">
              {filteredItems.map((item) => {
                const isSelected = selected?.id === item.id;

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelected(item)}
                    className={`w-full border-b border-line p-4 text-left transition-colors hover:bg-bg ${
                      isSelected ? "bg-primary/5" : ""
                    }`}
                  >
                    <div className="flex items-start gap-3">

                      {/* Student avatar */}
                      <div
                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${
                          isSelected
                            ? "bg-primary text-white"
                            : "bg-primary/10 text-primary"
                        }`}
                      >
                        {getInitials(item.student_name)}
                      </div>

                      <div className="min-w-0 flex-1">

                        <div className="flex items-start justify-between gap-2">
                          <p className="truncate text-sm font-semibold text-ink">
                            {item.student_name || "Student"}
                          </p>

                          <span className="shrink-0 text-[10px] text-ink-muted">
                            {formatMessageTime(item.last_message_at)}
                          </span>
                        </div>

                        <p className="mt-1 truncate text-xs text-ink-muted">
                          {item.student_email || item.student_id}
                        </p>

                        <div className="mt-2 flex items-center justify-between gap-2">
                          <p className="truncate text-xs font-medium text-ink">
                            {item.subject}
                          </p>

                          <span
                            className={`shrink-0 rounded-full px-2 py-1 text-[10px] capitalize ${
                              item.status === "open"
                                ? "bg-green-100 text-green-700"
                                : "bg-bg text-ink-muted"
                            }`}
                          >
                            {item.status}
                          </span>
                        </div>

                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </aside>

        {/* RIGHT: Selected conversation */}
        <div className="flex min-h-[550px] min-w-0 flex-col">

          {!selected ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-primary/10">
                <MessageSquare
                  size={30}
                  className="text-primary"
                />
              </div>

              <h2 className="mt-4 font-semibold">
                Select a student conversation
              </h2>

              <p className="mt-2 max-w-sm text-sm text-ink-muted">
                Select a query from the left panel to view the
                conversation and reply to the student.
              </p>
            </div>
          ) : (
            <>
              {/* Conversation header */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">

                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
                    {getInitials(selected.student_name)}
                  </div>

                  <div className="min-w-0">
                    <h2 className="truncate font-semibold">
                      {selected.student_name || "Student"}
                    </h2>

                    <p className="mt-1 truncate text-xs text-ink-muted">
                      {selected.student_email || selected.student_id}
                    </p>

                    <p className="mt-1 text-xs text-ink-muted">
                      Query: {selected.subject}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-medium capitalize ${
                      selected.status === "open"
                        ? "bg-green-100 text-green-700"
                        : "bg-bg text-ink-muted"
                    }`}
                  >
                    {selected.status}
                  </span>

                  {selected.status === "open" ? (
                    <button
                      type="button"
                      disabled={updatingStatus}
                      onClick={() => void updateStatus("resolved")}
                      className="btn-outline inline-flex items-center gap-2 text-xs"
                    >
                      <CheckCircle2 size={15} />

                      {updatingStatus
                        ? "Updating..."
                        : "Resolve"}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={updatingStatus}
                      onClick={() => void updateStatus("open")}
                      className="btn-primary inline-flex items-center gap-2 text-xs"
                    >
                      <RotateCcw size={15} />

                      {updatingStatus
                        ? "Updating..."
                        : "Reopen"}
                    </button>
                  )}
                </div>
              </div>

              {/* Messages */}
              <div className="flex-1 space-y-4 overflow-y-auto bg-bg/40 p-4 md:p-6">

                {messagesLoading && messages.length === 0 ? (
                  <p className="text-center text-sm text-ink-muted">
                    Loading conversation...
                  </p>
                ) : messages.length === 0 ? (
                  <div className="py-10 text-center">
                    <User
                      size={28}
                      className="mx-auto text-ink-muted"
                    />

                    <p className="mt-3 text-sm text-ink-muted">
                      No messages in this conversation.
                    </p>
                  </div>
                ) : (
                  messages.map((message) => {
                    const mine = message.sender_id === adminId;

                    return (
                      <div
                        key={message.id}
                        className={`flex ${
                          mine ? "justify-end" : "justify-start"
                        }`}
                      >
                        <div
                          className={`max-w-[85%] rounded-xl px-4 py-3 md:max-w-[70%] ${
                            mine
                              ? "bg-primary text-white"
                              : "border border-line bg-surface text-ink"
                          }`}
                        >
                          <p className="mb-1 text-[10px] font-semibold opacity-70">
                            {mine
                              ? "Admin"
                              : selected.student_name || "Student"}
                          </p>

                          <p className="whitespace-pre-wrap break-words text-sm">
                            {message.body}
                          </p>

                          <p
                            className={`mt-2 text-[10px] ${
                              mine
                                ? "text-white/70"
                                : "text-ink-muted"
                            }`}
                          >
                            {formatMessageTime(message.created_at)}
                          </p>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Reply form */}
              <form
                onSubmit={sendReply}
                className="flex items-end gap-3 border-t border-line bg-surface p-4"
              >
                <textarea
                  className="input min-h-12 flex-1 resize-y"
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  maxLength={5000}
                  rows={2}
                  placeholder="Reply to the student..."
                  required
                />

                <button
                  type="submit"
                  disabled={sending || !reply.trim()}
                  className="btn-primary flex h-12 items-center gap-2"
                >
                  <Send size={16} />

                  <span className="hidden sm:inline">
                    {sending ? "Sending..." : "Reply"}
                  </span>
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
