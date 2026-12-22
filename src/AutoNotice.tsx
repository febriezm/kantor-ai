import { type ReactNode, useEffect, useRef, useState } from 'react';

interface Props {
  message: string | null | undefined;
  durationMs?: number;
  exitMs?: number;
  as?: 'small' | 'p' | 'div';
  className?: string;
  role?: string;
  onDone?: () => void;
  children?: ReactNode;
}

/**
 * Komponen notifikasi dengan animasi masuk & keluar halus lalu hilang otomatis setelah beberapa detik.
 */
export default function AutoNotice({
  message,
  durationMs = 4500,
  exitMs = 280,
  as = 'small',
  className = '',
  role,
  onDone,
  children,
}: Props) {
  const [rendered, setRendered] = useState<string | null>(() => (message && message.trim() ? message : null));
  const [leaving, setLeaving] = useState(false);
  const [animKey, setAnimKey] = useState(0);
  const renderedRef = useRef<string | null>(rendered);
  const onDoneRef = useRef(onDone);

  renderedRef.current = rendered;
  onDoneRef.current = onDone;

  useEffect(() => {
    const text = typeof message === 'string' && message.trim() ? message : null;
    let fadeTimer: number | undefined;
    let hideTimer: number | undefined;

    if (text) {
      setRendered(text);
      setLeaving(false);
      setAnimKey((k) => k + 1);
      fadeTimer = window.setTimeout(() => setLeaving(true), durationMs);
      hideTimer = window.setTimeout(() => {
        setRendered(null);
        setLeaving(false);
        onDoneRef.current?.();
      }, durationMs + exitMs);
    } else if (renderedRef.current) {
      setLeaving(true);
      hideTimer = window.setTimeout(() => {
        setRendered(null);
        setLeaving(false);
      }, exitMs);
    }

    return () => {
      if (fadeTimer !== undefined) window.clearTimeout(fadeTimer);
      if (hideTimer !== undefined) window.clearTimeout(hideTimer);
    };
  }, [message, durationMs, exitMs]);

  if (!rendered) return null;

  const Tag = as;
  const fullClass = `${className} ko-anim-notice ${leaving ? 'is-leaving' : 'is-entering'}`.trim();

  return (
    <Tag key={animKey} className={fullClass} role={role}>
      {children ?? rendered}
    </Tag>
  );
}
