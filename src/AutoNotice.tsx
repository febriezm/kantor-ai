import { type ReactNode, useEffect, useId, useRef } from 'react';
import { inferToastVariant, type ToastVariant, useToast } from './ToastContext';

interface Props {
  message: string | null | undefined;
  variant?: ToastVariant;
  durationMs?: number;
  exitMs?: number;
  as?: 'small' | 'p' | 'div';
  className?: string;
  role?: string;
  onDone?: () => void;
  children?: ReactNode;
}

/**
 * Bridge komponen notifikasi ke sistem global Floating Toast pojok kanan atas (`ToastProvider`).
 * Mempertahankan API deklaratif lama sehingga seluruh modul otomatis konsisten tanpa mengubah logic pemanggil.
 */
export default function AutoNotice({
  message,
  variant,
  durationMs = 3800,
  as = 'small',
  className = '',
  role,
  onDone,
  children,
}: Props) {
  const toast = useToast();
  const id = useId();
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    if (!toast) return;
    const text = typeof message === 'string' && message.trim() ? message.trim() : null;
    if (text) {
      toast.upsertToast(`notice-${id}`, {
        message: text,
        content: children,
        variant: variant ?? inferToastVariant(text, role),
        durationMs,
        onDismiss: () => onDoneRef.current?.(),
      });
    } else {
      toast.dismissToast(`notice-${id}`);
    }
  }, [toast, id, message, variant, durationMs, role, children]);

  useEffect(() => {
    if (!toast) return;
    return () => {
      toast.dismissToast(`notice-${id}`);
    };
  }, [toast, id]);

  if (toast) return null;

  const text = typeof message === 'string' && message.trim() ? message.trim() : null;
  if (!text) return null;
  const Tag = as;
  return (
    <Tag className={`${className} ko-toast is-${variant ?? inferToastVariant(text, role)}`.trim()} role={role}>
      {children ?? text}
    </Tag>
  );
}
