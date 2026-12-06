import type { Session } from "@universe/shared";
import Avatar from "./Avatar";
export type Screen = "home" | "explore" | "friends" | "profile" | "courses" | "messages" | "settings";
const nav: {id:Screen; label:string}[] = [{id:"home",label:"Home"},{id:"explore",label:"Explore"},{id:"courses",label:"Courses"},{id:"messages",label:"Messages"},{id:"friends",label:"Friends"},{id:"profile",label:"Profile"},{id:"settings",label:"Settings"}];
export default function Sidebar({session, screen, onNavigate, onLogout, loggingOut, logoutError}: {session:Session; screen:Screen; onNavigate:(s:Screen)=>void; onLogout:()=>void; loggingOut:boolean; logoutError:string}) {
 return <aside className="uv-sidebar"><div className="uv-logo">UniVerse</div><nav aria-label="Main navigation">{nav.map(n=><button key={n.id} className={screen===n.id?"uv-nav-active":""} aria-current={screen===n.id?"page":undefined} onClick={()=>onNavigate(n.id)}>{n.label}</button>)}</nav><button className="uv-sidebar-user uv-user-link" onClick={()=>onNavigate("profile")}><Avatar user={session.user}/><div><strong>{session.user.name}</strong><div className="uv-muted">{session.user.university.name}</div></div></button><button className="uv-outline" onClick={onLogout} disabled={loggingOut}>{loggingOut?"Logging out...":"Log out"}</button>{logoutError&&<p className="auth-error" role="alert">{logoutError}</p>}</aside>;
}
