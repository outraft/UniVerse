import { useState } from "react";
import type { Me, Session } from "@universe/shared";
import AuthPage from "./pages/AuthPage";
import HomePage from "./pages/HomePage";
import ProfilePage from "./pages/ProfilePage";
import ExplorePage from "./pages/ExplorePage";
import FriendsPage from "./pages/FriendsPage";
import Sidebar from "./components/Sidebar";
import type {Screen} from "./components/Sidebar";
import "./styles/social.css";
import { ApiError, logout } from "./services/api";
import "./styles/global.css";

export default function App() {
  // Session is in memory for this first milestone. Refreshing returns to login.
  const [session, setSession] = useState<Session | null>(null);
  const [screen,setScreen]=useState<Screen>("home");
  const [profileId,setProfileId]=useState<number|null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");

  async function handleLogout() {
    if (!session || loggingOut) return;
    setLoggingOut(true);
    setLogoutError("");
    try {
      await logout(session.token);
      setSession(null);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) setSession(null);
      else setLogoutError(cause instanceof Error ? cause.message : "Could not log out.");
    } finally {
      setLoggingOut(false);
    }
  }

  function navigate(next:Screen){setScreen(next);if(next==="profile")setProfileId(session?.user.id??null);window.scrollTo({top:0});}
  function openProfile(id:number){setProfileId(id);setScreen("profile");window.scrollTo({top:0});}
  function updateMe(me:Me){setSession(old=>old?{...old,user:me}:old);}
  if (!session) return <AuthPage onAuthenticated={s=>{setSession(s);setScreen("home");setProfileId(null);}} />;

  return <div className="uv-shell"><Sidebar session={session} screen={screen} onNavigate={navigate} onLogout={handleLogout} loggingOut={loggingOut} logoutError={logoutError}/>{screen==="home"?<HomePage session={session} onOpenProfile={openProfile} onExplore={()=>navigate("explore")}/>:screen==="explore"?<ExplorePage session={session} onOpen={openProfile} onFriends={()=>navigate("friends")}/>:screen==="friends"?<FriendsPage session={session} onOpen={openProfile} onExplore={()=>navigate("explore")}/>:<ProfilePage key={profileId??session.user.id} session={session} id={profileId??session.user.id} onOpen={openProfile} onFriends={()=>navigate("friends")} onMeUpdated={updateMe}/>}</div>;
}
