import type { ReactNode } from "react";

interface AuthLayoutProps {
  children: ReactNode;
  centered?: boolean;
}

export default function AuthLayout({ children, centered = false }: AuthLayoutProps) {
  return (
    <main className="auth-layout">
      <section className="auth-brand" aria-label="UniVerse">
        <div>
          <p className="auth-logo">UniVerse</p>
          <p className="auth-slogan">Verified students. One universe.</p>
        </div>
      </section>
      <section className="auth-content">
        <div className={`auth-card${centered ? " auth-card--centered" : ""}`}>
          {children}
        </div>
      </section>
    </main>
  );
}
