import { useState } from "react";
import type { Comment, Post, Session } from "@universe/shared";
import { LIMITS } from "@universe/shared";
import Avatar from "./Avatar";
import { addComment, deleteComment, deletePost, downloadNote, errorMessage, fileUrl, getComments, toggleLike } from "../services/feed";
export default function PostCard({ post, session, onChange, onDelete, onOpenProfile }: { post: Post; session: Session; onChange: (p: Post) => void; onDelete: (id: number) => void; onOpenProfile?: (id:number)=>void }) {
  const [open, setOpen] = useState(false);
  const [comments, setComments] = useState<Comment[]>([]);
  const [cursor, setCursor] = useState<number | null>(null);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [imageFailed, setImageFailed] = useState(false);
  const token = session.token;
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setError("");
    try { await action(); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }
  async function loadComments(next?: number) {
    const data = await getComments(token, post.id, next);
    setComments(old => next === undefined ? data.items : [...old, ...data.items]); setCursor(data.nextCursor);
  }
  return <article className="uv-card uv-post">
    <header className="uv-author"><Avatar user={post.author} /><div><div className="uv-name">{onOpenProfile?<button className="uv-user-link" onClick={()=>onOpenProfile(post.author.id)}>{post.author.name}</button>:post.author.name} <span className="uv-badge">Verified</span></div><div className="uv-muted">{post.author.university.name} · {new Date(post.createdAt).toLocaleString()}</div></div></header>
    <p className="uv-body">{post.body}</p>
    {post.imageUrl && (imageFailed ? <p className="uv-muted">Image unavailable.</p> : <img className="uv-post-image" src={fileUrl(post.imageUrl)} alt="Post attachment" onError={() => setImageFailed(true)} />)}
    {post.note && <div className="uv-note"><div><strong>{post.note.title}</strong><div className="uv-muted">PDF · {post.note.course?.name ?? "Lecture note"} · {post.note.downloadCount} downloads</div></div><button className="uv-outline" disabled={busy} onClick={() => run(async () => { if (post.note) { await downloadNote(token, post.note); onChange({...post, note: {...post.note, downloadCount: post.note.downloadCount + 1}}); } })}>Download</button></div>}
    <div className="uv-actions"><button className={post.likedByMe ? "uv-liked" : ""} aria-pressed={post.likedByMe} disabled={busy} onClick={() => run(async () => onChange(await toggleLike(token, post)))}>{post.likedByMe ? "Liked" : "Like"} · {post.likeCount}</button><button disabled={busy} aria-expanded={open} onClick={() => { if (open) setOpen(false); else void run(async () => { await loadComments(); setOpen(true); }); }}>Comment · {post.commentCount}</button>{post.author.id === session.user.id && <button className="uv-delete" disabled={busy} onClick={() => { if (window.confirm("Delete this post?")) void run(async () => { await deletePost(token, post.id); onDelete(post.id); }); }}>Delete</button>}</div>
    {error && <p className="auth-error" role="alert">{error}</p>}
    {open && <section className="uv-comments" aria-label="Comments">{comments.length === 0 && <p className="uv-muted">No comments yet.</p>}{comments.map(c => <div className="uv-comment" key={c.id}><Avatar user={c.author}/><div className="uv-comment-main"><strong>{c.author.name}</strong><p>{c.body}</p></div>{(c.author.id === session.user.id || post.author.id === session.user.id) && <button className="uv-delete" disabled={busy} onClick={() => run(async () => { await deleteComment(token, post.id, c.id); setComments(old => old.filter(x => x.id !== c.id)); onChange({...post, commentCount: Math.max(0, post.commentCount-1)}); })}>Delete</button>}</div>)}
    {cursor !== null && <button className="uv-outline" disabled={busy} onClick={() => run(async () => loadComments(cursor))}>More comments</button>}
    <form className="uv-comment-form" onSubmit={e => { e.preventDefault(); if (!body.trim()) return; void run(async () => { const c = await addComment(token, post.id, body.trim()); if (cursor === null) setComments(old => [...old, c]); else await loadComments(); setBody(""); onChange({...post, commentCount: post.commentCount+1}); }); }}><input aria-label="Write a comment" placeholder="Write a comment..." value={body} onChange={e => setBody(e.target.value)} maxLength={LIMITS.commentMax} required/><button className="primary-button" disabled={busy || !body.trim()}>Send</button></form></section>}
  </article>;
}
