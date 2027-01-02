import { useEffect, useRef, useState } from 'react';
import { AppIcon, IconLabel } from './Icons';

interface SqlQueryCardProps {
  sql: string;
  dbName?: string | null;
  adjusted?: boolean;
  floorLocked?: boolean;
  compact?: boolean;
  title?: string;
  onConfirmAdjusted?: () => void;
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  const val = String(text || '');
  if (!val) return false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(val);
      return true;
    }
  } catch {
    /* fallback execCommand */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = val;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export default function SqlQueryCard({
  sql,
  dbName,
  adjusted = false,
  floorLocked = false,
  compact = false,
  title = 'Query SQL Database (Eksekusi Manual)',
  onConfirmAdjusted,
}: SqlQueryCardProps) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = async () => {
    const ok = await copyTextToClipboard(sql);
    if (!ok) return;
    setCopied(true);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className={`ko-sql-card${adjusted ? ' is-done' : ''}${compact ? ' is-compact' : ''}`}>
      <div className="ko-sql-head">
        <div className="ko-sql-title-wrap">
          <b>
            <IconLabel icon="database" size={13} gap={5}>
              {title}
            </IconLabel>
          </b>
          {dbName && <code className="ko-sql-db-chip">{dbName}</code>}
          <span className={`ko-sql-status ${adjusted ? 'ok' : 'warn'}`}>
            {adjusted ? 'Sudah Dieksekusi' : 'Perlu Eksekusi Manual'}
          </span>
        </div>
        <div className="ko-sql-actions">
          <button
            type="button"
            className={`ko-sql-copy-btn${copied ? ' is-copied' : ''}`}
            onClick={() => void handleCopy()}
            title="Salin query SQL ke clipboard"
          >
            <IconLabel icon={copied ? 'check' : 'copy'} size={12} gap={5}>
              {copied ? 'Tersalin!' : 'Salin Query'}
            </IconLabel>
          </button>
          {!adjusted && onConfirmAdjusted && (
            <button
              type="button"
              className="ko-sql-confirm-btn"
              disabled={floorLocked}
              title={floorLocked ? 'Buka Key Lantai terlebih dahulu' : 'Tandai query SQL sudah dijalankan di DB'}
              onClick={onConfirmAdjusted}
            >
              <IconLabel icon="check-circle" size={12} gap={5}>
                Tandai Selesai
              </IconLabel>
            </button>
          )}
        </div>
      </div>
      <pre className="ko-sql-pre" aria-label="Query SQL eksekusi manual">
        <code>{sql}</code>
      </pre>
    </div>
  );
}
