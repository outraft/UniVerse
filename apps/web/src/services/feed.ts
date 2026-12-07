import type { Comment, Course, FeedScope, FriendRequests, Note, Page, Post, UploadedImage } from "@universe/shared";
import { API_URL, apiRequest, notifyUnauthorized } from "./api";
const json = (method: string, data: unknown): RequestInit => ({ method, body: JSON.stringify(data) });
export const fileUrl = (path: string) => `${API_URL}${path}`;
export const getPosts = (token: string, scope: FeedScope, cursor?: number) => apiRequest<Page<Post>>(`/posts?scope=${scope}${cursor === undefined ? "" : `&cursor=${cursor}`}`, {}, token);
export const createPost = (token: string, body: string, imageId?: string) => apiRequest<Post>("/posts", json("POST", { body, imageId }), token);
export const toggleLike = (token: string, post: Post) => apiRequest<Post>(`/posts/${post.id}/like`, { method: post.likedByMe ? "DELETE" : "PUT" }, token);
export const deletePost = (token: string, id: number) => apiRequest<void>(`/posts/${id}`, { method: "DELETE" }, token);
export const getComments = (token: string, id: number, cursor?: number) => apiRequest<Page<Comment>>(`/posts/${id}/comments${cursor === undefined ? "" : `?cursor=${cursor}`}`, {}, token);
export const addComment = (token: string, id: number, body: string) => apiRequest<Comment>(`/posts/${id}/comments`, json("POST", { body }), token);
export const deleteComment = (token: string, postId: number, id: number) => apiRequest<void>(`/posts/${postId}/comments/${id}`, { method: "DELETE" }, token);
export function uploadImage(token: string, file: File) {
  const body = new FormData(); body.append("file", file);
  return apiRequest<UploadedImage>("/files", { method: "POST", body }, token);
}
export const getRequests = (token: string) => apiRequest<FriendRequests>("/friends/requests", {}, token);
export const acceptFriend = (token: string, id: number) => apiRequest<unknown>(`/friends/requests/${id}/accept`, { method: "POST" }, token);
export const declineFriend = (token: string, id: number) => apiRequest<void>(`/friends/${id}`, { method: "DELETE" }, token);
export const getMyCourses = (token: string) => apiRequest<Page<Course>>("/courses?filter=mine", {}, token);
export async function downloadNote(token: string, note: Note) {
  const response = await fetch(fileUrl(note.downloadUrl), { headers: { Authorization: `Bearer ${token}` } });
  notifyUnauthorized(response, token);
  if (!response.ok) throw new Error(`Download failed (${response.status}).`);
  const url = URL.createObjectURL(await response.blob());
  const a = document.createElement("a"); a.href = url; a.download = note.fileName; document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const errorMessage = (e: unknown) => e instanceof Error ? e.message : "Something went wrong.";
