import { useState, type FormEvent } from "react";
import { LIMITS, type Session } from "@universe/shared";
import AuthLayout from "../components/AuthLayout";
import { ApiError, login, register, resendCode, verifyEmail } from "../services/api";

type Step = "login" | "signup" | "verify" | "success";

interface AuthPageProps {
  onAuthenticated: (session: Session) => void;
}

export default function AuthPage({ onAuthenticated }: AuthPageProps) {
  const [step, setStep] = useState<Step>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [verifiedSession, setVerifiedSession] = useState<Session | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  function goTo(next: Step) {
    setError("");
    setNotice("");
    setCode("");
    if (next === "login") setPassword("");
    setStep(next);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    setNotice("");
    setBusy(true);
    try {
      if (step === "login") {
        const session = await login(email, password);
        setPassword("");
        onAuthenticated(session);
      } else if (step === "signup") {
        if (!name.trim()) throw new Error("Please enter your full name.");
        await register(name.trim(), email, password);
        goTo("verify");
      } else if (step === "verify") {
        const session = await verifyEmail(email, password, code);
        setVerifiedSession(session);
        setPassword(""); // Never persist the registration password.
        goTo("success");
      }
    } catch (cause) {
      if (step === "login" && cause instanceof ApiError && cause.code === "not_verified") {
        goTo("verify");
        setNotice("Your email is not verified yet. Enter your code or request a new one.");
      } else {
        setError(cause instanceof Error ? cause.message : "Something went wrong.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleResend() {
    if (busy) return;
    setError("");
    setNotice("");
    setBusy(true);
    try {
      await resendCode(email);
      setNotice("If your account is awaiting verification, a code has been requested. Wait at least one minute between requests.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not request a new code.");
    } finally {
      setBusy(false);
    }
  }

  if (step === "success" && verifiedSession) {
    return (
      <AuthLayout centered>
        <div className="auth-check" aria-hidden="true">✓</div>
        <h1>Email verified</h1>
        <p className="auth-muted">Your university email has been confirmed.<br />Welcome to UniVerse!</p>
        <button className="primary-button" type="button" onClick={() => onAuthenticated(verifiedSession)}>
          Continue to UniVerse
        </button>
      </AuthLayout>
    );
  }

  const isLogin = step === "login";
  const isSignup = step === "signup";
  const isVerify = step === "verify";

  return (
    <AuthLayout>
      <h1>{isLogin ? "Welcome back" : isSignup ? "Create your account" : "Verify your email"}</h1>
      <p className="auth-muted">
        {isLogin ? "Log in with your university email" : isSignup ? "Join verified students across Türkiye" : "We sent a 6-digit code to your university email"}
      </p>
      <form className="auth-form" onSubmit={handleSubmit}>
        {isSignup && (
          <label className="auth-field">
            Full name
            <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Elif Demir" autoComplete="name" maxLength={LIMITS.nameMax} required disabled={busy} />
          </label>
        )}
        {!isVerify && (
          <>
            <label className="auth-field">
              University email
              <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@university.edu.tr" autoComplete="email" maxLength={254} required disabled={busy} />
            </label>
            <label className="auth-field">
              Password
              <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="••••••••" autoComplete={isLogin ? "current-password" : "new-password"} minLength={LIMITS.passwordMin} maxLength={LIMITS.passwordMax} required disabled={busy} />
            </label>
          </>
        )}
        {isVerify && (
          <label className="auth-field">
            Verification code
            <input className="verification-input" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="000000" required disabled={busy} />
          </label>
        )}
        {error && <p className="auth-error" role="alert">{error}</p>}
        {notice && <p className="auth-notice" role="status">{notice}</p>}
        <button className="primary-button" type="submit" disabled={busy}>
          {busy ? "Please wait..." : isLogin ? "Log in" : isSignup ? "Create account" : "Verify email"}
        </button>
      </form>
      {isLogin && <p className="auth-footer">Don’t have an account? <button type="button" className="text-button" disabled={busy} onClick={() => goTo("signup")}>Sign up</button></p>}
      {isSignup && <p className="auth-footer">Already have an account? <button type="button" className="text-button" disabled={busy} onClick={() => goTo("login")}>Log in</button></p>}
      {isVerify && (
        <>
          <p className="auth-footer">Didn’t get a code? <button type="button" className="text-button" disabled={busy} onClick={handleResend}>Resend</button></p>
          <button type="button" className="text-button" disabled={busy} onClick={() => goTo("signup")}>Back to sign up</button>
        </>
      )}
    </AuthLayout>
  );
}
