import { useState } from 'react';
import AutoNotice from './AutoNotice';
import { KANTOR } from './config';
import { AppIcon } from './Icons';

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
              <AppIcon name="lock" size={18} />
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
                <AppIcon name="user" size={16} className="ko-auth-input-icon" />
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
              <AppIcon name="key" size={16} className="ko-auth-input-icon" />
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
                <AppIcon name={showPassword ? 'eye-off' : 'eye'} size={16} />
              </button>
            </div>
          </label>

          <AutoNotice
            as="p"
            className="ko-auth-err"
            role="alert"
            durationMs={5000}
            message={error}
            onDone={() => setError(null)}
          />
        </div>

        <button type="submit" className="ko-auth-submit" disabled={!canSubmit}>
          {busy ? (
            <>
              <AppIcon name="loader" size={16} />
              <span>Memverifikasi…</span>
            </>
          ) : (
            <>
              <span>Buka Dashboard</span>
              <AppIcon name="arrow-right" size={16} strokeWidth={2.2} />
            </>
          )}
        </button>

        <div className="ko-auth-foot">
          <AppIcon name="shield-check" size={14} />
          <span>Sesi cookie HttpOnly terenkripsi · Proteksi brute-force aktif</span>
        </div>
      </form>
    </div>
  );
}
