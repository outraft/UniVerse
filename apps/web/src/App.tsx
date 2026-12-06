import { useState } from "react";
import type { Session } from "@universe/shared";
import AuthPage from "./pages/AuthPage";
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

  // Temporary integration-check screen. The real Home Feed is the next milestone.
  return (
    <main className="session-check">
      <section className="auth-card">
        <h1>Welcome, {session.user.name}!</h1>
        <p>{session.user.university.name}</p>
        <p className="auth-muted">You are signed in. Home Feed is the next development step.</p>
        {logoutError && <p className="auth-error" role="alert">{logoutError}</p>}
        <button className="primary-button" type="button" onClick={handleLogout} disabled={loggingOut}>
          {loggingOut ? "Logging out..." : "Log out"}
        </button>
      </section>
    </main>
  );
}
