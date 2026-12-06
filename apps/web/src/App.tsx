import { useState } from "react";
import type { Session } from "@universe/shared";
import AuthPage from "./pages/AuthPage";
import HomePage from "./pages/HomePage";
import { ApiError, logout } from "./services/api";
import "./styles/global.css";

export default function App() {
  // Session is in memory for this first milestone. Refreshing returns to login.
  const [session, setSession] = useState<Session | null>(null);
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

  if (!session) return <AuthPage onAuthenticated={setSession} />;

  return <HomePage session={session} onLogout={handleLogout} loggingOut={loggingOut} logoutError={logoutError} />;
}
