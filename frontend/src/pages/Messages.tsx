
import {
  useCallback,
  useEffect,
  useState,
  type FormEvent,
} from "react";
import {
  MessageSquare,
  Plus,
  Send,
  RefreshCw,
  ArrowLeft,
} from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { api, errorMessage } from "../lib/api";
import type {
  Conversation,
  Message,
  ApiPage,
} from "../lib/messaging";
import { useAuth } from "../features/auth/AuthContext";
import { useMessagingUnread } from "../lib/useMessagingUnread";

export default function Messages() {
  const { session } = useAuth();
  const userId = session?.user?.id;

  const [searchParams, setSearchParams] = useSearchParams();
  const { refresh: refreshUnread } = useMessagingUnread();

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selected, setSelected] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);

  const [subject, setSubject] = useState("");
  const [newMessage, setNewMessage] = useState("");
  const [reply, setReply] = useState("");

  const [creating, setCreating] = useState(false);
  const [loading, setLoading] = useState(true);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  // Load only the authenticated student's conversations.
  const loadConversations = useCallback(async () => {
    setError("");

    try {
      const response = await api.get<ApiPage<Conversation>>(
        "/messages/conversations"
      );

      setConversations(response.data.items);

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
  }, []);

  // Load messages for the selected conversation.
  const loadMessages = useCallback(
    async (id: string) => {
      setMessagesLoading(true);

      try {
        const response = await api.get<Message[]>(
          `/messages/conversations/${id}/messages`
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

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  // Open a specific conversation from a notification.
  useEffect(() => {
    const conversationId = searchParams.get("conversation");

    if (!conversationId || loading) return;

    const match = conversations.find(
      (item) => item.id === conversationId
    );

    if (match) {
      setCreating(false);
      setSelected(match);
      setSearchParams({}, { replace: true });
    } else {
      // The conversation is not available in this student's
      // own conversation list.
      setSearchParams({}, { replace: true });
    }
  }, [
    searchParams,
    conversations,
    loading,
    setSearchParams,
  ]);

  // Load messages when the selected conversation changes.
  useEffect(() => {
    if (selected?.id) {
      setMessages([]);
      void loadMessages(selected.id);
    } else {
      setMessages([]);
    }
  }, [selected?.id, loadMessages]);

  // Create a new support query.
  async function createQuery(e: FormEvent) {
    e.preventDefault();

    if (
      !subject.trim() ||
      subject.trim().length < 3 ||
      !newMessage.trim() ||
      sending
    ) {
      return;
    }

    setSending(true);
    setError("");

    try {
      const response = await api.post<Conversation>(
        "/messages/conversations",
        {
          subject: subject.trim(),
          message: newMessage.trim(),
        }
      );

      setSubject("");
      setNewMessage("");
      setCreating(false);

      setSelected(response.data);

      await loadConversations();
      await loadMessages(response.data.id);
      await refreshUnread();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSending(false);
    }
  }

  // Reply inside the existing conversation.
  async function sendReply(e: FormEvent) {
    e.preventDefault();

    if (!selected || !reply.trim() || sending) return;

    setSending(true);
    setError("");

    try {
      await api.post(
        `/messages/conversations/${selected.id}/messages`,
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

  function openNewQuery() {
    setSelected(null);
    setMessages([]);
    setCreating(true);
    setError("");
  }

  function closeNewQuery() {
    setCreating(false);
    setSubject("");
    setNewMessage("");
    setError("");
  }

  return (
    <section className="container-page py-8 md:py-12">

      {/* Page heading */}
      <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-primary">
            STUDENT SUPPORT
          </p>

          <h1 className="mt-1 text-3xl font-semibold">
            Contact Admin
          </h1>

          <p className="mt-2 text-sm text-ink-muted">
            Submit a query and track responses from our support team.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            if (creating) {
              closeNewQuery();
            } else {
              openNewQuery();
            }
          }}
          className="btn-primary inline-flex items-center gap-2"
        >
          <Plus size={17} />
          {creating ? "Close form" : "Submit a query"}
        </button>
      </div>

      {/* Error message */}
      {error && (
        <div className="mb-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* New query form */}
      {creating && (
        <form
          onSubmit={createQuery}
          className="mb-6 space-y-4 rounded-xl border border-line bg-surface p-5"
        >
          <h2 className="font-semibold">
            New support query
          </h2>

          <div>
            <label className="mb-1 block text-sm font-medium">
              Subject
            </label>

            <input
              className="input w-full"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              minLength={3}
              maxLength={200}
              placeholder="Briefly describe your issue"
              required
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium">
              Describe your query
            </label>

            <textarea
              className="input min-h-32 w-full resize-y"
              value={newMessage}
              onChange={(e) => setNewMessage(e.target.value)}
              maxLength={5000}
              placeholder="Explain how our team can help..."
              required
            />
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="submit"
              disabled={
                sending ||
                !subject.trim() ||
                subject.trim().length < 3 ||
                !newMessage.trim()
              }
              className="btn-primary"
            >
              {sending ? "Submitting..." : "Submit query"}
            </button>

            <button
              type="button"
              className="btn-outline"
              onClick={closeNewQuery}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Queries and conversation */}
      <div className="grid min-h-[560px] overflow-hidden rounded-xl border border-line bg-surface md:grid-cols-[320px_minmax(0,1fr)]">

        {/* LEFT: My queries */}
        <aside
          className={`border-b border-line md:block md:border-b-0 md:border-r ${
            selected && !creating ? "hidden" : "block"
          }`}
        >
          <div className="flex items-center justify-between border-b border-line px-4 py-4">
            <h2 className="font-semibold">
              My Queries
            </h2>

            <button
              type="button"
              aria-label="Refresh queries"
              disabled={loading}
              onClick={() => {
                setLoading(true);
                void loadConversations();
              }}
              className="rounded-md p-2 text-ink-muted hover:bg-bg"
            >
              <RefreshCw
                size={16}
                className={loading ? "animate-spin" : ""}
              />
            </button>
          </div>

          {loading ? (
            <p className="p-5 text-sm text-ink-muted">
              Loading your queries...
            </p>
          ) : conversations.length === 0 ? (
            <div className="p-6 text-center">
              <MessageSquare
                className="mx-auto text-ink-muted"
                size={28}
              />

              <p className="mt-3 text-sm text-ink-muted">
                You haven't submitted any queries.
              </p>

              <button
                type="button"
                onClick={openNewQuery}
                className="mt-3 text-sm font-semibold text-primary hover:underline"
              >
                Submit your first query
              </button>
            </div>
          ) : (
            <div className="max-h-[520px] overflow-y-auto md:max-h-[680px]">
              {conversations.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setCreating(false);
                    setSelected(item);
                    setError("");
                  }}
                  className={`w-full border-b border-line p-4 text-left transition-colors hover:bg-bg ${
                    selected?.id === item.id
                      ? "bg-primary/5"
                      : ""
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="line-clamp-1 text-sm font-semibold">
                      {item.subject}
                    </span>

                    <span
                      className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-semibold ${
                        item.status === "open"
                          ? "bg-green-50 text-green-700"
                          : "bg-bg text-ink-muted"
                      }`}
                    >
                      {item.status}
                    </span>
                  </div>

                  <p className="mt-2 text-xs text-ink-muted">
                    Updated{" "}
                    {new Date(item.last_message_at).toLocaleString()}
                  </p>
                </button>
              ))}
            </div>
          )}
        </aside>

        {/* RIGHT: Conversation panel */}
        <div
          className={`min-h-[500px] flex-col ${
            selected || creating ? "flex" : "hidden md:flex"
          }`}
        >
          {!selected ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              <MessageSquare
                size={38}
                className="text-primary/50"
              />

              <h2 className="mt-4 font-semibold">
                {creating
                  ? "Submit your support query"
                  : "Select one of your queries"}
              </h2>

              <p className="mt-2 max-w-sm text-sm text-ink-muted">
                {creating
                  ? "Our team will review your query and respond here."
                  : "Your submitted queries and admin replies will appear here."}
              </p>
            </div>
          ) : (
            <>
              {/* Conversation header */}
              <div className="flex items-center justify-between border-b border-line p-4">
                <div className="flex min-w-0 items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setSelected(null)}
                    className="rounded-md p-2 text-ink-muted hover:bg-bg md:hidden"
                    aria-label="Back to queries"
                  >
                    <ArrowLeft size={18} />
                  </button>

                  <div className="min-w-0">
                    <h2 className="truncate font-semibold">
                      {selected.subject}
                    </h2>

                    <p className="mt-1 text-xs capitalize text-ink-muted">
                      Query status: {selected.status}
                    </p>
                  </div>
                </div>

                <span
                  className={`rounded-full px-3 py-1 text-xs font-medium capitalize ${
                    selected.status === "open"
                      ? "bg-green-50 text-green-700"
                      : "bg-bg text-ink-muted"
                  }`}
                >
                  {selected.status}
                </span>
              </div>

              {/* Message history */}
              <div className="flex-1 space-y-4 overflow-y-auto bg-bg/40 p-4 md:p-6">
                {messagesLoading && messages.length === 0 ? (
                  <p className="text-center text-sm text-ink-muted">
                    Loading conversation...
                  </p>
                ) : messages.length === 0 ? (
                  <p className="text-center text-sm text-ink-muted">
                    No messages yet.
                  </p>
                ) : (
                  messages.map((message) => {
                    const mine = message.sender_id === userId;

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
                            {mine ? "You" : "Varenya Support"}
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
                            {new Date(
                              message.created_at
                            ).toLocaleString()}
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
                className="flex items-end gap-3 border-t border-line p-4"
              >
                <textarea
                  className="input min-h-12 flex-1 resize-y"
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  maxLength={5000}
                  placeholder="Reply to the support team..."
                  rows={2}
                  required
                />

                <button
                  type="submit"
                  disabled={sending || !reply.trim()}
                  aria-label="Send reply"
                  className="btn-primary flex h-12 items-center gap-2"
                >
                  <Send size={16} />

                  <span className="hidden sm:inline">
                    {sending ? "Sending..." : "Send"}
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
