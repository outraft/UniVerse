/**
 * @universe/shared: the API contract between backend and frontend.
 *
 * Only types and plain constants live here (no server code), so the web app can
 * import this package safely. If you change a response shape in apps/api,
 * change it here too; the typechecker will then point at every mismatch.
 *
 * Conventions:
 *  - Dates are ISO 8601 strings (JSON has no Date type).
 *  - File URLs are paths relative to the API origin, e.g. "/files/<id>".
 */

/** Upload and text limits. The server enforces them; the UI can mirror them. */
export const LIMITS = {
  passwordMin: 8,
  passwordMax: 128,
  nameMax: 80,
  bioMax: 500,
  postBodyMax: 5000,
  commentMax: 2000,
  messageMax: 4000,
  noteTitleMax: 150,
  imageMaxBytes: 5 * 1024 * 1024,
  pdfMaxBytes: 20 * 1024 * 1024,
  pageSizeDefault: 20,
  pageSizeMax: 50,
} as const;

/** The three filter chips above the feed in the Figma design. */
export type FeedScope = "all" | "university" | "friends";

export interface University {
  id: number;
  domain: string;
  name: string;
}

/** Compact user, embedded wherever an avatar + name is shown. */
export interface UserSummary {
  id: number;
  name: string;
  avatarUrl: string | null;
  university: University;
}

/** How the signed-in user relates to another user. */
export type FriendStatus = "self" | "none" | "friends" | "request_sent" | "request_received";

export interface UserProfile extends UserSummary {
  bio: string;
  department: string;
  createdAt: string;
  friendStatus: FriendStatus;
  friendCount: number;
  postCount: number;
}

/** The signed-in user. The only shape that includes the email address. */
export interface Me extends UserProfile {
  email: string;
}

export interface Course {
  id: number;
  code: string;
  name: string;
  university: University;
  memberCount: number;
  noteCount: number;
  joinedByMe: boolean;
}

export interface Note {
  id: number;
  title: string;
  course: { id: number; code: string; name: string } | null;
  uploader: UserSummary;
  fileName: string;
  sizeBytes: number;
  downloadCount: number;
  /** Needs the Authorization header: fetch it as a blob, do not use a bare <a href>. */
  downloadUrl: string;
  createdAt: string;
}

export interface Post {
  id: number;
  author: UserSummary;
  body: string;
  imageUrl: string | null;
  /** Set when the post shares a note ("Shared a note: ... (PDF)"). */
  note: Note | null;
  likeCount: number;
  commentCount: number;
  likedByMe: boolean;
  createdAt: string;
}

export interface Comment {
  id: number;
  postId: number;
  author: UserSummary;
  body: string;
  createdAt: string;
}

export interface Message {
  id: number;
  senderId: number;
  recipientId: number;
  body: string;
  readAt: string | null;
  createdAt: string;
}

export interface Conversation {
  user: UserSummary;
  lastMessage: Message;
  unreadCount: number;
}

export interface UploadedImage {
  id: string;
  url: string;
}

export interface Session {
  token: string;
  expiresAt: string;
  user: Me;
}

export interface SearchResults {
  users: UserSummary[];
  courses: Course[];
  notes: Note[];
}

/** One page of a list. Pass nextCursor back as ?cursor= ; null means no more. */
export interface Page<T> {
  items: T[];
  nextCursor: number | null;
}

export interface FriendRequests {
  incoming: UserSummary[];
  outgoing: UserSummary[];
}

/** Body of every non-2xx response. */
export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown };
}

/** WebSocket: messages the client sends. "auth" must be first. */
export type ClientEvent = { type: "auth"; token: string } | { type: "ping" };

/** WebSocket: messages the server pushes. */
export type ServerEvent =
  | { type: "ready"; userId: number }
  | { type: "pong" }
  | { type: "message.new"; message: Message }
  | { type: "message.read"; byUserId: number; readAt: string }
  | { type: "friend.request"; from: UserSummary }
  | { type: "friend.accepted"; by: UserSummary };
