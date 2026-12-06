import type { ApiErrorBody, Session } from "@universe/shared";

export const API_URL = (import.meta.env.VITE_API_URL || "http://localhost:3000").replace(/\/+$/, "");

export class ApiError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string) {
    super(message);
    this.name = "ApiError";
  }
}

// All pages use the same API helper; the token is never printed to the console.
export async function apiRequest<T>(path: string, options: RequestInit = {}, token?: string): Promise<T> {
  const headers = new Headers(options.headers);
  if (typeof options.body === "string" && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (token) headers.set("Authorization", `Bearer ${token}`);

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, { ...options, headers });
  } catch {
    throw new Error("Could not connect to UniVerse. Check that the API server is running.");
  }

  if (!response.ok) {
    const data = (await response.json().catch(() => null)) as ApiErrorBody | null;
    throw new ApiError(response.status, data?.error?.code ?? "request_failed",
      data?.error?.message ?? `Request failed (${response.status}).`);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export function login(email: string, password: string) {
  return apiRequest<Session>("/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
}
export function register(name: string, email: string, password: string) {
  return apiRequest<{ ok: boolean }>("/auth/register", { method: "POST", body: JSON.stringify({ name, email, password }) });
}
export function verifyEmail(email: string, password: string, code: string) {
  return apiRequest<Session>("/auth/verify", { method: "POST", body: JSON.stringify({ email, password, code }) });
}
export function resendCode(email: string) {
  return apiRequest<{ ok: boolean }>("/auth/resend", { method: "POST", body: JSON.stringify({ email }) });
}
export function logout(token: string) {
  return apiRequest<void>("/auth/logout", { method: "POST" }, token);
}
