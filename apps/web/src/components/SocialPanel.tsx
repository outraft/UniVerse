import {useEffect,useState} from "react";
import type {Course,FriendRequests,Session,UserSummary} from "@universe/shared";
import {getFriends} from "../services/social";
import {getMyCourses,getRequests,errorMessage} from "../services/feed";
import StudentRow from "./StudentRow";
export default function SocialPanel({session,onOpen,onFriends,revision=0}:{session:Session;onOpen:(id:number)=>void;onFriends:()=>void;revision?:number}) {
 const [friends,setFriends]=useState<UserSummary[]|null>(null);const [requests,setRequests]=useState<FriendRequests|null>(null);const [courses,setCourses]=useState<Course[]|null>(null);const [error,setError]=useState("");
 useEffect(()=>{let active=true;setError("");Promise.all([getFriends(session.token),getRequests(session.token),getMyCourses(session.token)]).then(([f,r,c])=>{if(active){setFriends(f.items);setRequests(r);setCourses(c.items);}}).catch(e=>{if(active)setError(errorMessage(e));});return()=>{active=false;};},[session.token,revision]);
 return <aside className="uv-right"><section className="uv-card uv-panel"><h2>Friends</h2>{error&&<p className="auth-error" role="alert">{error}</p>}{!friends&&!error&&<p className="uv-muted">Loading...</p>}{friends?.length===0&&<p className="uv-muted">No friends yet.</p>}{friends?.slice(0,4).map(u=><StudentRow key={u.id} user={u} onOpen={onOpen}/>)}<button className="uv-outline" onClick={onFriends}>Manage friends{requests?.incoming.length?` (${requests.incoming.length} new)`:""}</button></section><section className="uv-card uv-panel"><h2>Your Courses</h2>{courses?.length===0&&<p className="uv-muted">You haven't joined any courses yet.</p>}{courses?.map(c=><div key={c.id} className="uv-course-row"><span className="uv-avatar" aria-hidden="true"/><div><strong>{c.name}</strong><p className="uv-muted">{c.code} · {c.noteCount} notes</p></div></div>)}</section></aside>;
}
