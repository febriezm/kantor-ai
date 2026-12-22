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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !password.trim()) return;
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

  return (
    <div className="ko-auth-gate" role="main" aria-label="Login Kantor AI">
      <form className="ko-auth-card" onSubmit={submit}>
        <div className="ko-auth-brand">
          <img src="/logo-aurora.png" alt="Logo Aurora" />
          <div>
            <strong>{KANTOR.nama}</strong>
            <small>{KANTOR.subjudul}</small>
          </div>
        </div>

        <div className="ko-auth-head">
          <h1>🔒 Masuk ke Dashboard</h1>
          <p>
            {usernameRequired
              ? 'Masukkan username dan kata sandi akses yang dikonfigurasi pada server (.env).'
              : 'Masukkan kata sandi / token akses yang dikonfigurasi pada server (.env).'}
          </p>
        </div>

        {usernameRequired && (
          <label className="ko-auth-field">
            <span>Username</span>
            <input
              type="text"
              autoComplete="username"
              autoFocus
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="admin"
              disabled={busy}
            />
          </label>
        )}

        <label className="ko-auth-field">
          <span>{usernameRequired ? 'Kata Sandi' : 'Kata Sandi / Token Akses'}</span>
          <input
            type="password"
            autoComplete="current-password"
            autoFocus={!usernameRequired}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••••••"
            disabled={busy}
          />
        </label>

        <AutoNotice
          as="p"
          className="ko-auth-err"
          role="alert"
          durationMs={5000}
          message={error ? `⚠ ${error}` : null}
          onDone={() => setError(null)}
        />

        <button type="submit" className="ko-auth-submit" disabled={busy || !password.trim() || (usernameRequired && !username.trim())}>
          {busy ? '⏳ Memverifikasi…' : '🔓 Buka Dashboard'}
        </button>

        <small className="ko-auth-hint">Sesi disimpan menggunakan cookie terenkripsi HttpOnly + pengamanan anti-brute-force.</small>
      </form>
    </div>
  );
}
