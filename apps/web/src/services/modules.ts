import type { Course, Note, Page, Conversation, Message } from "@universe/shared";
import {apiRequest} from "./api";
export type CourseFilter = "all" | "mine" | "university";
const json=(method:string,data:unknown):RequestInit=>({method,body:JSON.stringify(data)});
export const listCourses=(token:string,filter:CourseFilter,q="",cursor?:number)=>apiRequest<Page<Course>>(`/courses?filter=${filter}&q=${encodeURIComponent(q)}${cursor===undefined?"":`&cursor=${cursor}`}`,{},token);
export const courseDetail=(token:string,id:number)=>apiRequest<Course>(`/courses/${id}`,{},token);
export const createCourse=(token:string,code:string,name:string)=>apiRequest<Course>("/courses",json("POST",{code,name}),token);
export const membership=(token:string,course:Course)=>apiRequest<Course>(`/courses/${course.id}/membership`,{method:course.joinedByMe?"DELETE":"PUT"},token);
export const listNotes=(token:string,id:number,cursor?:number)=>apiRequest<Page<Note>>(`/notes?courseId=${id}${cursor===undefined?"":`&cursor=${cursor}`}`,{},token);
export function shareNote(token:string,id:number,title:string,file:File){const body=new FormData();body.append("file",file);body.append("title",title);body.append("courseId",String(id));return apiRequest<Note>("/notes",{method:"POST",body},token);}
export const removeNote=(token:string,id:number)=>apiRequest<void>(`/notes/${id}`,{method:"DELETE"},token);
export const conversations=(token:string)=>apiRequest<{items:Conversation[]}>("/messages/conversations",{},token);
export const history=(token:string,id:number,cursor?:number)=>apiRequest<Page<Message>>(`/messages/${id}${cursor===undefined?"":`?cursor=${cursor}`}`,{},token);
export const sendMessage=(token:string,id:number,body:string)=>apiRequest<Message>(`/messages/${id}`,json("POST",{body}),token);
export const markRead=(token:string,id:number)=>apiRequest<{updated:number}>(`/messages/${id}/read`,{method:"POST"},token);
