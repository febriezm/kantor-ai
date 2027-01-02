import { useCallback, useEffect, useState } from 'react';
import AutoNotice from './AutoNotice';
import { useConfirm } from './ConfirmDialog';
import { AppIcon, IconLabel } from './Icons';
import SqlQueryCard from './SqlQueryCard';
import type { WorkflowSimState } from './workflow';

export interface DiffFileEntry {
  path: string;
  status: string;
  additions: number;
  deletions: number;
  untracked?: boolean;
}

export interface TicketDiffResponse {
  ok: boolean;
  ticketId?: string;
  appKey?: string;
  appName?: string;
  mcpDb?: string;
  mergeStatus?: string | null;
  worktreeCleaned?: boolean;
  alreadyMergedInGit?: boolean;
  dbQuery?: string | null;
  requiresDbWrite?: boolean;
  dbAdjustedByUser?: boolean;
  hasOrigin?: boolean;
  remoteBranchExists?: boolean;
  branchAheadCount?: number;
  needsPush?: boolean;
  mode?: 'worktree' | 'branch';
  workDir?: string;
  baseBranch?: string;
  branch?: string;
  filesChanged?: number;
  totalAdditions?: number;
  totalDeletions?: number;
  files?: DiffFileEntry[];
  truncated?: boolean;
  diffText?: string;
  error?: string;
}

interface Props {
  ticketId: string | null;
  onClose: () => void;
  onStateSync?: (nextState: WorkflowSimState) => void;
  floorLocked?: boolean;
  floorNumber?: number;
}

function classifyDiffLine(line: string): 'hdr' | 'hunk' | 'add' | 'del' | 'ctx' {
  if (
    line.startsWith('diff --git') ||
    line.startsWith('index ') ||
    line.startsWith('--- ') ||
    line.startsWith('+++ ') ||
    line.startsWith('new file mode') ||
    line.startsWith('deleted file mode')
  ) {
    return 'hdr';
  }
  if (line.startsWith('@@')) return 'hunk';
  if (line.startsWith('+')) return 'add';
  if (line.startsWith('-')) return 'del';
  return 'ctx';
}

export default function DiffModal({ ticketId, onClose, onStateSync, floorLocked = false, floorNumber }: Props) {
  const confirm = useConfirm();
  const [loading, setLoading] = useState(false);
  const [actionBusy, setActionBusy] = useState<'cleanup' | 'push' | 'db' | null>(null);
  const [actionNotice, setActionNotice] = useState<{ kind: 'ok' | 'warn'; text: string; allowForceCleanup?: boolean } | null>(null);
  const [data, setData] = useState<TicketDiffResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadDiff = useCallback(async () => {
    if (!ticketId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/tickets/diff?ticketId=${encodeURIComponent(ticketId)}`);
      const body = (await res.json()) as TicketDiffResponse;
      if (!res.ok || !body.ok) {
        setError(body.error || 'Gagal memuat diff Git untuk task ini.');
        setData(null);
      } else {
        setData(body);
      }
    } catch {
      setError('Tidak dapat terhubung ke backend worker untuk membaca diff.');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [ticketId]);

  useEffect(() => {
    if (!ticketId) {
      setData(null);
      setError(null);
      setActionNotice(null);
      return;
    }
    setActionNotice(null);
    loadDiff();
  }, [ticketId, loadDiff]);

  useEffect(() => {
    if (!ticketId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ticketId, onClose]);

  const handleGitPush = async () => {
    if (!ticketId || actionBusy || !data?.branch) return;
    setActionBusy('push');
    setActionNotice(null);
    try {
      const res = await fetch('/api/tickets/git-push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticketId, branch: data.branch }),
      });
      const body = await res.json();
      if (body?.state && onStateSync) onStateSync(body.state);
      if (!res.ok || !body?.ok) {
        setActionNotice({ kind: 'warn', text: body?.error || `Gagal push branch ${data.branch} ke origin.` });
      } else {
        setActionNotice({
          kind: 'ok',
          text:
            body.message ||
            `Branch ${data.branch} berhasil di-push ke origin/${data.branch}. Silakan merge manual ke development lalu production.`,
        });
        await loadDiff();
      }
    } catch {
      setActionNotice({ kind: 'warn', text: 'Gagal terhubung ke backend worker saat push branch Git.' });
    } finally {
      setActionBusy(null);
    }
  };

  const handleConfirmDb = async () => {
    if (!ticketId || actionBusy || floorLocked) return;
    setActionBusy('db');
    setActionNotice(null);
    try {
      const res = await fetch('/api/tickets/db-adjusted', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticketId }),
      });
      const body = await res.json();
      if (body?.state && onStateSync) onStateSync(body.state);
      if (!res.ok) {
        setActionNotice({ kind: 'warn', text: body?.error || 'Gagal menandai penyesuaian DB.' });
      } else {
        setData((prev) => (prev ? { ...prev, dbAdjustedByUser: true } : prev));
        setActionNotice({ kind: 'ok', text: `Query SQL ${ticketId} ditandai sudah dieksekusi di database.` });
      }
    } catch {
      setActionNotice({ kind: 'warn', text: 'Gagal terhubung ke backend worker.' });
    } finally {
      setActionBusy(null);
    }
  };

  const handleWorktreeCleanup = async (force = false) => {
    if (!ticketId || actionBusy) return;
    const isWt = data?.mode === 'worktree';
    const ok = await confirm({
      title: force ? `Hapus Paksa Worktree ${ticketId}?` : `Hapus Worktree ${ticketId}?`,
      message: force
        ? `Seluruh perubahan yang belum di-commit pada worktree .aurora-worktrees/${ticketId} akan dihapus permanen.`
        : isWt
          ? `Folder worktree sementara .aurora-worktrees/${ticketId} akan dihapus.`
          : `Worktree / penggabungan untuk branch ${data?.branch || ticketId} akan ditutup dan dibersihkan.`,
      detail: `Hanya folder worktree sementara (.aurora-worktrees) yang dihapus; branch fitur (${data?.branch || ticketId}) dan commit Anda tetap tersimpan di Git.`,
      confirmLabel: force ? 'Ya, Hapus Paksa' : 'Ya, Hapus Worktree',
    });
    if (!ok) return;
    setActionBusy('cleanup');
    setActionNotice(null);
    try {
      const res = await fetch('/api/tickets/worktree-cleanup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticketId, force }),
      });
      const body = await res.json();
      if (body?.state && onStateSync) onStateSync(body.state);
      if (!res.ok || !body?.ok) {
        setActionNotice({
          kind: 'warn',
          text: body?.error || 'Gagal membersihkan worktree.',
          allowForceCleanup: Boolean(body?.dirty),
        });
      } else {
        setActionNotice({
          kind: 'ok',
          text: body.cleaned > 0
            ? `Folder worktree ${ticketId} berhasil dibersihkan (branch ${data?.branch || ticketId} tetap tersimpan).`
            : 'Worktree sudah dibersihkan.',
        });
        setData((prev) => (prev ? { ...prev, worktreeCleaned: true } : prev));
        await loadDiff();
      }
    } catch {
      setActionNotice({ kind: 'warn', text: 'Gagal terhubung ke backend worker saat cleanup worktree.' });
    } finally {
      setActionBusy(null);
    }
  };

  if (!ticketId) return null;

  const lines = data?.diffText ? data.diffText.split(/\r?\n/) : [];
  const files = data?.files ?? [];
  const protectedBranches = new Set(['HEAD', 'development', 'production', 'main', 'master', '-']);
  const isFeatureBranch = Boolean(data?.branch && !protectedBranches.has(data.branch));
  const isMergedDev = Boolean(data?.mergeStatus === 'merged_dev' || data?.mergeStatus === 'merged_prod' || data?.alreadyMergedInGit);
  const branchPushedSynced = Boolean(data?.hasOrigin && isFeatureBranch && data?.remoteBranchExists && !data?.needsPush);
  const canPushBranch = Boolean(data?.hasOrigin && isFeatureBranch && data?.needsPush);
  const canCleanWorktree = Boolean(data?.mode === 'worktree' && !data?.worktreeCleaned);

  return (
    <div className="ko-diff-overlay" role="dialog" aria-modal="true" aria-label={`Diff Kode ${ticketId}`} onClick={onClose}>
      <div className="ko-diff-modal" onClick={(e) => e.stopPropagation()}>
        <header className="ko-diff-head">
          <div className="ko-diff-title-wrap">
            <strong>
              <IconLabel icon="search" size={15}>Diff Kode · {ticketId}</IconLabel>
            </strong>
            <div className="ko-diff-badges">
              {data?.mode && (
                <span className={`ko-sim-badge ${data.mode === 'worktree' ? 'ok' : ''}`}>
                  {data.mode === 'worktree' ? 'Worktree Terisolasi' : 'Mode Branch'}
                </span>
              )}
              {isMergedDev && (
                <span className="ko-sim-badge ok">
                  <IconLabel icon="check" size={12} gap={4}>Merged ke {data?.baseBranch || 'development'}</IconLabel>
                </span>
              )}
              {data?.hasOrigin && isFeatureBranch && (
                <span className={`ko-sim-badge ${branchPushedSynced ? 'ok' : 'warn'}`}>
                  {branchPushedSynced ? (
                    <IconLabel icon="check" size={12} gap={4}>Branch di-push ke origin</IconLabel>
                  ) : (
                    <IconLabel icon="arrow-up" size={12} gap={4}>Siap push ke origin</IconLabel>
                  )}
                </span>
              )}
              {data?.worktreeCleaned && (
                <span className="ko-sim-badge">
                  <IconLabel icon="broom" size={12} gap={4}>Worktree Dibersihkan</IconLabel>
                </span>
              )}
              {data?.branch && (
                <span className="ko-sim-badge">
                  <IconLabel icon="git-branch" size={12} gap={4}>{data.baseBranch || 'development'} → {data.branch}</IconLabel>
                </span>
              )}
              {typeof data?.filesChanged === 'number' && (
                <span className="ko-sim-badge">
                  {data.filesChanged} file · +{data.totalAdditions ?? 0} / -{data.totalDeletions ?? 0}
                </span>
              )}
            </div>
          </div>
          <div className="ko-diff-actions">
            <button type="button" className="ko-diff-btn" disabled={loading || Boolean(actionBusy)} onClick={loadDiff}>
              <span className="ko-btn-ico" aria-hidden="true">
                <AppIcon name={loading ? 'loader' : 'refresh'} size={14} />
              </span>
              <span>{loading ? 'Memuat…' : 'Muat Ulang'}</span>
            </button>
            <button type="button" className="ko-diff-btn" onClick={onClose} aria-label="Tutup diff">
              <span className="ko-btn-ico" aria-hidden="true">
                <AppIcon name="close" size={14} />
              </span>
              <span>Tutup</span>
            </button>
          </div>
        </header>

        <div className="ko-diff-body">
          <AutoNotice
            as="div"
            variant={actionNotice?.kind === 'ok' ? 'success' : actionNotice?.allowForceCleanup ? 'warning' : actionNotice ? 'error' : undefined}
            message={actionNotice?.text ?? null}
            durationMs={actionNotice?.allowForceCleanup || actionNotice?.kind === 'warn' ? 7500 : 3800}
            onDone={() => setActionNotice(null)}
          >
            {actionNotice ? (
              <div className="ko-toast-rich">
                <div className="ko-toast-text ko-ico-label">
                  <AppIcon name={actionNotice.kind === 'ok' ? 'check-circle' : 'alert'} size={15} />
                  <span>{actionNotice.text}</span>
                </div>
                {actionNotice.allowForceCleanup && (
                  <div className="ko-toast-actions">
                    <button
                      type="button"
                      disabled={Boolean(actionBusy)}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleWorktreeCleanup(true);
                      }}
                    >
                      <AppIcon name="broom" size={13} />
                      <span>Hapus Paksa</span>
                    </button>
                  </div>
                )}
              </div>
            ) : undefined}
          </AutoNotice>

          {loading && !data ? (
            <p className="ko-diff-empty">Memuat diff perubahan Git…</p>
          ) : error ? (
            <p className="ko-diff-empty warn">
              <IconLabel icon="alert" size={14}>{error}</IconLabel>
            </p>
          ) : files.length === 0 && !data?.diffText ? (
            <p className="ko-diff-empty">
              {isMergedDev
                ? `Branch ${data?.branch || ticketId} sudah digabungkan ke ${data?.baseBranch || 'development'}.`
                : `Belum ada perubahan kode terdeteksi pada branch/worktree ${data?.branch || '-'}.`}
            </p>
          ) : (
            <>
              {data?.dbQuery && (
                <SqlQueryCard
                  sql={data.dbQuery}
                  dbName={data.mcpDb}
                  adjusted={Boolean(data.dbAdjustedByUser)}
                  floorLocked={floorLocked}
                  onConfirmAdjusted={() => void handleConfirmDb()}
                />
              )}

              {files.length > 0 && (
                <div className="ko-diff-files">
                  {files.map((f) => (
                    <div key={f.path} className="ko-diff-file-chip">
                      <span className={`ko-diff-st st-${f.status.toLowerCase()}`}>{f.status}</span>
                      <code>{f.path}</code>
                      <small>
                        {f.untracked ? 'Baru' : `+${f.additions} -${f.deletions}`}
                      </small>
                    </div>
                  ))}
                </div>
              )}

              {lines.length > 0 ? (
                <div className="ko-diff-code" role="region" aria-label="Isi unified diff">
                  {lines.map((line, idx) => (
                    <div key={idx} className={`ko-diff-line ${classifyDiffLine(line)}`}>
                      <span>{line || ' '}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="ko-diff-empty">Hanya ada file baru (untracked) yang belum di-stage ke Git.</p>
              )}
              {data?.truncated && (
                <small className="ko-diff-trunc">Sebagian diff dipotong agar tampilan tetap ringan di browser.</small>
              )}
            </>
          )}
        </div>

        {(isFeatureBranch || canCleanWorktree || data?.worktreeCleaned) && (
          <footer className="ko-diff-foot">
            <span className="ko-diff-foot-hint">
              {floorLocked ? (
                <IconLabel icon="key" size={13}>
                  {`Akses Lantai ${floorNumber ?? ''} terkunci. Buka Key Lantai ${floorNumber ?? ''} untuk push/hapus worktree.`}
                </IconLabel>
              ) : branchPushedSynced ? (
                <IconLabel icon="check" size={13}>
                  {`Branch ${data?.branch} sudah di-push ke origin/${data?.branch} — silakan merge manual ke development lalu production.`}
                </IconLabel>
              ) : canPushBranch ? (
                `Push branch ${data?.branch} ke origin agar dapat Anda merge manual ke development → production.`
              ) : (
                `Branch ${data?.branch || ticketId} siap pada repositori lokal.`
              )}
            </span>
            <div className="ko-diff-foot-btns">
              {canCleanWorktree && (
                <button
                  type="button"
                  className="ko-diff-btn cleanup"
                  disabled={Boolean(actionBusy) || floorLocked}
                  onClick={() => handleWorktreeCleanup(false)}
                >
                  <AppIcon name={actionBusy === 'cleanup' ? 'loader' : 'broom'} size={14} />
                  <span>{actionBusy === 'cleanup' ? 'Membersihkan…' : 'Hapus Worktree'}</span>
                </button>
              )}
              {canPushBranch && (
                <button
                  type="button"
                  className="ko-diff-btn push"
                  disabled={Boolean(actionBusy) || floorLocked}
                  onClick={handleGitPush}
                >
                  <AppIcon name={actionBusy === 'push' ? 'loader' : 'rocket'} size={14} />
                  <span>{actionBusy === 'push' ? 'Mengirim branch…' : `Push ${data?.branch}`}</span>
                </button>
              )}
            </div>
          </footer>
        )}
      </div>
    </div>
  );
}
