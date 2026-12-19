
export type ConversationStatus = "open" | "resolved";

export type ConversationFilter =
  | ConversationStatus
  | "all";

export interface Conversation {
  id: string;
  student_id: string;
  subject: string;
  status: ConversationStatus;
  last_message_at: string;
  created_at: string;

  // Available in the admin conversations API.
  student_name?: string | null;
  student_email?: string | null;
}

export interface Message {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  created_at: string;
}

export interface Notification {
  id: string;
  conversation_id: string | null;
  notification_type: string;
  title: string;
  body: string;
  read_at: string | null;
  created_at: string;
}

export interface ApiPage<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

export interface UnreadCount {
  unread_messages: number;
  unread_notifications: number;
}
