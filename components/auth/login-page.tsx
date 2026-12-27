"use client";
import { useState, type FormEvent } from "react";
import { Eye, EyeOff, ArrowRight, Lock01, ShieldTick, BarChartSquare02 } from "@untitledui/icons";
import { Button } from "@/components/ui/button";
import { Brand } from "@/components/workspace/brand";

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
      <div className="login-column">
        <Brand />
        <form className="login-compose" onSubmit={handleSubmit}>
          <div className="login-mark"><Lock01 size={24} /></div>
          <h1>Welcome back</h1>
          <p>Sign in to your survey workspace.</p>
          <label htmlFor="login-password">Admin password</label>
          <div className="login-compose-shell">
            <input
              id="login-password"
              autoFocus
              type={reveal ? "text" : "password"}
              required
              autoComplete="current-password"
              placeholder="Enter your password"
              value={password}
              aria-invalid={!!error}
              aria-describedby={error ? "login-error" : undefined}
              onChange={e => onPasswordChange(e.target.value)}
            />
            <button type="button" className="login-reveal"
              aria-label={reveal ? "Hide password" : "Show password"}
              onClick={() => setReveal(v => !v)}>
              {reveal ? <EyeOff size={20} /> : <Eye size={20} />}
            </button>
          </div>
          {error && <p className="login-error" id="login-error" role="alert">{error}</p>}
          <Button type="submit" variant="primary" disabled={busy || !password.trim()}>
            {busy ? "Signing in…" : <>Sign in <ArrowRight size={18} /></>}
          </Button>
        </form>
        <p className="login-note"><ShieldTick size={17} /> Admin only <span>·</span> Encrypted session</p>
      </div>
      <aside className="login-art">
        <p><BarChartSquare02 size={21} /> Survey analytics</p>
        <h2>Every response,<br />in focus.</h2>
        <svg className="login-waves" viewBox="0 0 800 640" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="ribbon" x1="0" y1="0" x2="1" y2="0">
              <stop stopColor="#a3a3a3" /><stop offset=".45" stopColor="#fff" /><stop offset="1" stopColor="#d4d4d4" />
            </linearGradient>
          </defs>
          {Array.from({ length: 88 }, (_, i) => (
            <path key={i} d={`M-10 ${310+i*3.8} C240 ${-35+i*6}, 350 ${620-i*3.5}, 580 ${240+i*2.6} S800 ${25+i*6}, 860 ${70+i*4}`}
              fill="none" stroke="url(#ribbon)" strokeOpacity={0.86-i*0.008} strokeWidth={1.3} />
          ))}
          {Array.from({ length: 54 }, (_, i) => (
            <path key={i} d={`M-10 ${460-i*2} Q200 ${610-i*7}, 410 ${340+i*2} T830 ${270+i*4}`}
              fill="none" stroke="#dedede" strokeOpacity=".32" />
          ))}
        </svg>
      </aside>
    </main>
  );
}

export function LoginLoading() {
  return <main className="login-stage-loading"><Brand /><p role="status">Loading workspace…</p></main>;
}
