"use client";
import { useState, type FormEvent } from "react";
import { Eye, EyeOff } from "lucide-react";

type LoginPageProps = {
  password: string;
  onPasswordChange: (value: string) => void;
  error: string;
  busy: boolean;
  onSubmit: () => void;
};

export function LoginPage({ password, onPasswordChange, error, busy, onSubmit }: LoginPageProps) {
  const [reveal, setReveal] = useState(false);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    onSubmit();
  }

  return (
    <main className="login-stage">
      <div className="login-stage-inner">
        <p className="login-brand">
          <img src="/icon-logo.png" alt="" width={28} height={28} />
          See Through
        </p>
        <h1 className="login-headline">
          See Through<br />
          keeps every response clear.
        </h1>
        <form className="login-compose" onSubmit={handleSubmit}>
          <label className="sr-only" htmlFor="login-password">Admin password</label>
          <div className="login-compose-shell">
            <input
              id="login-password"
              autoFocus
              type={reveal ? "text" : "password"}
              required
              autoComplete="current-password"
              placeholder="Password"
              value={password}
              onChange={e => onPasswordChange(e.target.value)}
            />
            <button
              type="button"
              className="login-reveal"
              aria-label={reveal ? "Hide password" : "Show password"}
              onClick={() => setReveal(v => !v)}
            >
              {reveal ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
            <button type="submit" className="login-submit" disabled={busy || !password.trim()}>
              {busy ? "Signing in…" : "Sign in"}
            </button>
          </div>
          {error ? <p className="login-error" role="alert">{error}</p> : null}
        </form>
        <p className="login-note">
          survey analytics · <strong>private workspace</strong>
        </p>
        <nav className="login-links" aria-label="Policies">
          <span>Secure access</span>
          <span aria-hidden="true">·</span>
          <span>Admin only</span>
          <span aria-hidden="true">·</span>
          <span>Encrypted session</span>
        </nav>
      </div>
    </main>
  );
}

export function LoginLoading() {
  return (
    <main className="login-stage login-stage-loading">
      <div className="login-stage-inner">
        <p className="login-brand">
          <img src="/icon-logo.png" alt="" width={28} height={28} />
          See Through
        </p>
        <p className="login-note">Loading workspace…</p>
      </div>
    </main>
  );
}
