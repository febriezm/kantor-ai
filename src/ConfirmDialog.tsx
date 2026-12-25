import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppIcon } from './Icons';

export interface ConfirmOptions {
  title: string;
  message: string;
  detail?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'warn';
}

type ConfirmFn = (opts: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn | null>(null);

export function useConfirm(): ConfirmFn {
  const ctx = useContext(ConfirmContext);
  return useCallback<ConfirmFn>(
    (opts) => {
      if (ctx) return ctx(opts);
      if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
        return Promise.resolve(window.confirm([opts.title, opts.message, opts.detail].filter(Boolean).join('\n\n')));
      }
      return Promise.resolve(false);
    },
    [ctx],
  );
}

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<ConfirmOptions | null>(null);
  const resolverRef = useRef<((ok: boolean) => void) | null>(null);

  const settle = useCallback((ok: boolean) => {
    const fn = resolverRef.current;
    resolverRef.current = null;
    setCurrent(null);
    fn?.(ok);
  }, []);

  const confirm = useCallback<ConfirmFn>((opts) => {
    if (resolverRef.current) {
      resolverRef.current(false);
      resolverRef.current = null;
    }
    setCurrent(opts);
    return new Promise<boolean>((resolve) => {
      resolverRef.current = resolve;
    });
  }, []);

  useEffect(() => {
    if (!current) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        settle(false);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [current, settle]);

  useEffect(() => {
    return () => {
      if (resolverRef.current) {
        resolverRef.current(false);
        resolverRef.current = null;
      }
    };
  }, []);

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {current && (
        <div
          className="ko-confirm-overlay"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="ko-confirm-title"
          onClick={() => settle(false)}
        >
          <div className={`ko-confirm-modal tone-${current.tone || 'danger'}`} onClick={(e) => e.stopPropagation()}>
            <div className="ko-confirm-head">
              <span className="ko-confirm-icon" aria-hidden="true">
                <AppIcon name={current.tone === 'warn' ? 'alert' : 'trash'} size={20} />
              </span>
              <div className="ko-confirm-copy">
                <h3 id="ko-confirm-title">{current.title}</h3>
                <p>{current.message}</p>
              </div>
            </div>
            {current.detail && <div className="ko-confirm-detail">{current.detail}</div>}
            <div className="ko-confirm-acts">
              <button type="button" className="ko-confirm-btn cancel" onClick={() => settle(false)} autoFocus>
                {current.cancelLabel || 'Batal'}
              </button>
              <button type="button" className="ko-confirm-btn confirm" onClick={() => settle(true)}>
                {current.confirmLabel || 'Ya, Lanjutkan'}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}
