import type { ReactNode } from "react";
import type { UserSummary } from "@universe/shared";
import Avatar from "./Avatar";
export default function StudentRow({user,onOpen,children}:{user:UserSummary;onOpen:(id:number)=>void;children?:ReactNode}) {
 return <div className="uv-student-row"><button className="uv-person uv-user-link" onClick={()=>onOpen(user.id)}><Avatar user={user}/><div className="uv-person-text"><strong>{user.name}</strong><div className="uv-muted">{user.university.name}</div></div></button>{children&&<div className="uv-student-actions">{children}</div>}</div>;
}
