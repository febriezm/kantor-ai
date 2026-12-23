import { useState } from 'react';
import AutoNotice from './AutoNotice';
import { KANTOR } from './config';

export interface AuthSessionState {
  checked: boolean;
  authRequired: boolean;
  authenticated: boolean;
  usernameRequired: boolean;
  username: string | null;
  expiresAt?: number | null;
}

interface Props {
  usernameRequired: boolean;
  onAuthenticated: (next: AuthSessionState) => void;
}

export default function AuthGate({ usernameRequired, onAuthenticated }: Props) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !password.trim()) return;
    if (usernameRequired && !username.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        setError(data?.error || `Login gagal (HTTP ${res.status}).`);
        return;
      }
      setPassword('');
      onAuthenticated({
        checked: true,
        authRequired: Boolean(data.authRequired),
        authenticated: Boolean(data.authenticated),
        usernameRequired: Boolean(data.usernameRequired ?? usernameRequired),
        username: data.username ?? null,
        expiresAt: data.expiresAt ?? null,
      });
    } catch {
      setError('Tidak dapat terhubung ke backend worker untuk autentikasi.');
    } finally {
      setBusy(false);
    }
  };

  const canSubmit = !busy && Boolean(password.trim()) && (!usernameRequired || Boolean(username.trim()));

  return (
    <div className="ko-auth-gate" role="main" aria-label="Login Kantor AI">
      <div className="ko-auth-backdrop" aria-hidden="true" />
      <form className="ko-auth-card" onSubmit={submit} noValidate>
        <div className="ko-auth-brand">
          <div className="ko-auth-logo-box">
            <img src="/logo-aurora.png" alt="Logo Aurora" />
          </div>
          <div className="ko-auth-brand-copy">
            <strong>{KANTOR.nama}</strong>
            <small>{KANTOR.subjudul}</small>
          </div>
          <span className="ko-auth-pill">
            <i aria-hidden="true" />
            Kantor AI
          </span>
        </div>

        <div className="ko-auth-head">
          <div className="ko-auth-title-row">
            <span className="ko-auth-lock-badge" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="4" y="11" width="16" height="10" rx="2.5" />
                <path d="M8 11V7a4 4 0 0 1 8 0v4" />
              </svg>
            </span>
            <h1>Masuk ke Dashboard</h1>
          </div>
          <p>
            {usernameRequired
              ? 'Masukkan username dan kata sandi akses server untuk membuka ruang kerja AI.'
              : 'Masukkan kata sandi atau token akses server untuk membuka ruang kerja AI.'}
          </p>
        </div>

        <div className="ko-auth-fields">
          {usernameRequired && (
            <label className="ko-auth-field">
              <span>Username</span>
              <div className="ko-auth-input-wrap">
                <svg className="ko-auth-input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M20 21a8 8 0 0 0-16 0" />
                  <circle cx="12" cy="8" r="4" />
                </svg>
                <input
                  type="text"
                  autoComplete="username"
                  autoFocus
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Masukkan username"
                  disabled={busy}
                />
              </div>
            </label>
          )}

          <label className="ko-auth-field">
            <span>{usernameRequired ? 'Kata Sandi' : 'Kata Sandi / Token Akses'}</span>
            <div className="ko-auth-input-wrap has-toggle">
              <svg className="ko-auth-input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="7.5" cy="15.5" r="4.5" />
                <path d="m11 12 9-9" />
                <path d="m16 7 2 2" />
                <path d="m19 4 2 2" />
              </svg>
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                autoFocus={!usernameRequired}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Masukkan kata sandi"
                disabled={busy}
              />
              <button
                type="button"
                className="ko-auth-eye"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                title={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                disabled={busy}
              >
                {showPassword ? (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
                    <path d="M6.61 6.61A13.53 13.53 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
                    <line x1="2" x2="22" y1="2" y2="22" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                )}
              </button>
            </div>
          </label>

          <AutoNotice
            as="p"
            className="ko-auth-err"
            role="alert"
            durationMs={5000}
            message={error ? `⚠ ${error}` : null}
            onDone={() => setError(null)}
          />
        </div>

        <button type="submit" className="ko-auth-submit" disabled={!canSubmit}>
          {busy ? (
            <>
              <span className="ko-auth-spin" aria-hidden="true" />
              <span>Memverifikasi…</span>
            </>
          ) : (
            <>
              <span>Buka Dashboard</span>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M5 12h14" />
                <path d="m12 5 7 7-7 7" />
              </svg>
            </>
          )}
        </button>

        <div className="ko-auth-foot">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
            <path d="m9 12 2 2 4-4" />
          </svg>
          <span>Sesi cookie HttpOnly terenkripsi · Proteksi brute-force aktif</span>
        </div>
      </form>
    </div>
  );
}
