import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppIcon, stripLeadingStatusEmoji } from './Icons';

export type ToastVariant = 'warning' | 'success' | 'error' | 'info';

export interface ToastPayload {
  message: string;
  content?: ReactNode;
  variant?: ToastVariant;
  durationMs?: number;
  onDismiss?: () => void;
}

interface ToastEntry extends ToastPayload {
  id: string;
  variant: ToastVariant;
  durationMs: number;
  leaving: boolean;
  version: number;
}

interface ToastContextValue {
  upsertToast: (id: string, payload: ToastPayload) => void;
  dismissToast: (id: string) => void;
  removeToast: (id: string) => void;
}

const EXIT_MS = 220;
const DEFAULT_DURATION_MS = 3800;

export function inferToastVariant(message: string, role?: string): ToastVariant {
  const txt = (message || '').toLowerCase();
  if (
    role === 'alert' ||
    txt.includes('❌') ||
    /\b(gagal|error|ditolak|tidak valid|tidak dapat|belum merespons|invalid|salah)\b/i.test(txt)
  ) {
    return 'error';
  }
  if (
    txt.includes('✅') ||
    txt.includes('✓') ||
    /\b(berhasil|tersimpan|diperbarui|diaktifkan|tersinkron|terkirim|database aman|dimuat ulang|dibersihkan|terhubung)\b/i.test(
      txt,
    )
  ) {
    return 'success';
  }
  return 'warning';
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast() {
  return useContext(ToastContext);
}

function FloatingToastItem({
  entry,
  onStartExit,
  onRemove,
}: {
  entry: ToastEntry;
  onStartExit: (id: string) => void;
  onRemove: (id: string) => void;
}) {
  const [hovered, setHovered] = useState(false);
  const remainingRef = useRef(entry.durationMs);
  const startedAtRef = useRef(Date.now());
  const timerRef = useRef<number | undefined>(undefined);
  const onStartExitRef = useRef(onStartExit);
  const onRemoveRef = useRef(onRemove);

  onStartExitRef.current = onStartExit;
  onRemoveRef.current = onRemove;

  useEffect(() => {
    remainingRef.current = entry.durationMs;
  }, [entry.version, entry.durationMs]);

  useEffect(() => {
    if (entry.leaving) {
      const rm = window.setTimeout(() => onRemoveRef.current(entry.id), EXIT_MS);
      return () => window.clearTimeout(rm);
    }
    if (hovered || entry.durationMs <= 0) return;

    startedAtRef.current = Date.now();
    timerRef.current = window.setTimeout(() => {
      onStartExitRef.current(entry.id);
    }, Math.max(120, remainingRef.current));

    return () => {
      if (timerRef.current !== undefined) {
        window.clearTimeout(timerRef.current);
        timerRef.current = undefined;
      }
    };
  }, [entry.id, entry.leaving, entry.version, entry.durationMs, hovered]);

  const handleMouseEnter = () => {
    if (entry.leaving) return;
    if (timerRef.current !== undefined) {
      window.clearTimeout(timerRef.current);
      timerRef.current = undefined;
    }
    const elapsed = Date.now() - startedAtRef.current;
    remainingRef.current = Math.max(250, remainingRef.current - elapsed);
    setHovered(true);
  };

  const handleMouseLeave = () => {
    if (entry.leaving) return;
    setHovered(false);
  };

  const cls = `ko-toast is-${entry.variant} ${entry.leaving ? 'is-leaving' : 'is-entering'}`;

  return (
    <div
      className={cls}
      role={entry.variant === 'error' ? 'alert' : 'status'}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onClick={() => {
        if (!entry.leaving) onStartExit(entry.id);
      }}
      title="Klik untuk menutup notifikasi"
    >
      {entry.content ?? (
        <span className="ko-toast-text ko-ico-label">
          <AppIcon
            name={
              entry.variant === 'error'
                ? 'x-circle'
                : entry.variant === 'success'
                  ? 'check-circle'
                  : entry.variant === 'info'
                    ? 'info'
                    : 'alert'
            }
            size={15}
          />
          <span>{stripLeadingStatusEmoji(entry.message)}</span>
        </span>
      )}
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [entries, setEntries] = useState<ToastEntry[]>([]);

  const removeToast = useCallback((id: string) => {
    let dismissedCb: (() => void) | undefined;
    setEntries((prev) => {
      const target = prev.find((x) => x.id === id);
      dismissedCb = target?.onDismiss;
      return prev.filter((x) => x.id !== id);
    });
    if (dismissedCb) {
      window.setTimeout(() => dismissedCb?.(), 0);
    }
  }, []);

  const dismissToast = useCallback((id: string) => {
    setEntries((prev) => {
      const idx = prev.findIndex((x) => x.id === id);
      if (idx === -1 || prev[idx]!.leaving) return prev;
      const next = [...prev];
      next[idx] = { ...next[idx]!, leaving: true };
      return next;
    });
  }, []);

  const upsertToast = useCallback((id: string, payload: ToastPayload) => {
    const clean = (payload.message || '').trim();
    if (!clean && !payload.content) return;
    const variant = payload.variant ?? inferToastVariant(clean);
    const durationMs = payload.durationMs ?? DEFAULT_DURATION_MS;

    setEntries((prev) => {
      const idx = prev.findIndex((x) => x.id === id);
      if (idx !== -1) {
        const cur = prev[idx]!;
        const sameText = cur.message === payload.message && !cur.leaving;
        const next = [...prev];
        next[idx] = {
          ...cur,
          ...payload,
          id,
          variant,
          durationMs,
          leaving: false,
          version: sameText ? cur.version : cur.version + 1,
        };
        return next;
      }
      return [
        ...prev,
        {
          ...payload,
          id,
          variant,
          durationMs,
          leaving: false,
          version: 1,
        },
      ];
    });
  }, []);

  const ctx = useMemo<ToastContextValue>(
    () => ({ upsertToast, dismissToast, removeToast }),
    [upsertToast, dismissToast, removeToast],
  );

  return (
    <ToastContext.Provider value={ctx}>
      {children}
      {entries.length > 0 && (
        <div className="ko-toast-stack" aria-live="polite" aria-label="Notifikasi aplikasi">
          {entries.map((entry) => (
            <FloatingToastItem
              key={`${entry.id}:${entry.version}`}
              entry={entry}
              onStartExit={dismissToast}
              onRemove={removeToast}
            />
          ))}
        </div>
      )}
    </ToastContext.Provider>
  );
}
