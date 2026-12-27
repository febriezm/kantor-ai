import { useEffect, useRef, useState } from 'react';
import { AppIcon, IconLabel } from './Icons';
import type { SetupRequirementsSummary } from './setupChecklist';
import { useToast } from './ToastContext';
import {
  getAmoraAlertKey,
  getDesktopPermissionState,
  playPingSound,
  requestDesktopNotificationPermission,
  showDesktopTaskNotification,
  type AmoraTaskAlert,
  type DesktopPermissionState,
} from './amoraAlerts';
import { formatJakartaTime } from './workflow';

interface Props {
  recentAlerts: AmoraTaskAlert[];
  toasts: AmoraTaskAlert[];
  readKeys: Set<string>;
  unreadCount: number;
  soundEnabled: boolean;
  desktopEnabled: boolean;
  onToggleSound: (next: boolean) => void;
  onToggleDesktop: (next: boolean) => void;
  onDismissToast: (alertId: string) => void;
  onMarkOneRead: (alert: AmoraTaskAlert) => void;
  onMarkAllRead: () => void;
  onClearAlerts: () => void;
  onSelectTask: (alert: AmoraTaskAlert) => void;
  onOpenKanban: () => void;
}

const KIND_BADGE: Record<string, string> = {
  error: 'URGENT',
  bug: 'BUG',
  request: 'REQUEST',
};

export function AmoraBellControl({
  recentAlerts,
  readKeys,
  unreadCount,
  soundEnabled,
  desktopEnabled,
  setupSummary = null,
  onOpenKoneksiSetting,
  menuOpenReq = null,
  onToggleSound,
  onToggleDesktop,
  onMarkOneRead,
  onMarkAllRead,
  onClearAlerts,
  onSelectTask,
  onOpenKanban,
}: Omit<Props, 'toasts' | 'onDismissToast'> & {
  setupSummary?: SetupRequirementsSummary | null;
  onOpenKoneksiSetting?: (targetFloor?: 1 | 2) => void;
  menuOpenReq?: { open: boolean; seq: number } | null;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const lastMenuReqRef = useRef<number | null>(null);

  useEffect(() => {
    if (menuOpenReq && lastMenuReqRef.current !== menuOpenReq.seq) {
      lastMenuReqRef.current = menuOpenReq.seq;
      setMenuOpen(menuOpenReq.open);
    }
  }, [menuOpenReq]);
  const [perm, setPerm] = useState<DesktopPermissionState>(getDesktopPermissionState);
  const setupIncomplete = Boolean(setupSummary && !setupSummary.allReady);
  const singleIncompleteFloor =
    setupIncomplete && setupSummary?.incompleteFloors.length === 1
      ? setupSummary.incompleteFloors[0]!
      : null;

  useEffect(() => {
    if (!menuOpen) return;
    setPerm(getDesktopPermissionState());
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  const handleEnableDesktop = async () => {
    const nextPerm = await requestDesktopNotificationPermission();
    setPerm(nextPerm);
    if (nextPerm === 'granted') {
      onToggleDesktop(true);
      if (soundEnabled) playPingSound('request');
      showDesktopTaskNotification(
        [
          {
            alertId: `test-${Date.now()}`,
            ticketId: 'AMORA',
            externalId: null,
            appKey: 'inventori',
            appName: 'Kantor AI',
            floor: 1,
            pdam: 'PDAM Tirta Sukapura',
            kind: 'request',
            title: 'Notifikasi desktop aktif untuk task baru Amora!',
            source: 'amora',
            at: new Date().toISOString(),
          },
        ],
        undefined,
      );
    }
  };

  return (
    <div className="ko-notif-wrap">
      <button
        type="button"
        className={`ko-sim-toggle ko-notif-bell${unreadCount > 0 || setupIncomplete ? ' has-unread' : ''}${menuOpen ? ' is-open' : ''}`}
        aria-expanded={menuOpen}
        aria-label="Notifikasi task baru Amora"
        title={
          setupIncomplete
            ? `Setup awal wajib (${setupSummary?.doneCount ?? 0}/${setupSummary?.totalCount ?? 4}) & notifikasi task Amora`
            : 'Notifikasi task baru Amora, suara ping & notifikasi browser'
        }
        onClick={() => {
          const next = !menuOpen;
          setMenuOpen(next);
          if (soundEnabled && next) {
            playPingSound('request');
          }
        }}
      >
        <span className="ko-pill-lbl">
          <AppIcon name={soundEnabled ? 'bell' : 'bell-off'} size={15} />
          <span>Notifikasi</span>
        </span>
        <span className="ko-pill-meta">
          {unreadCount > 0
            ? `${unreadCount} baru`
            : setupIncomplete
              ? singleIncompleteFloor
                ? `Setup ${singleIncompleteFloor.shortLabel}`
                : 'Setup Wajib'
              : recentAlerts.length > 0
                ? `${recentAlerts.length} task`
                : '0 baru'}
        </span>
      </button>

      {menuOpen && (
        <div className="ko-notif-menu" role="dialog" aria-label="Pusat Notifikasi Amora">
          <div className="ko-notif-menu-head">
            <div>
              <b>Notifikasi Amora</b>
              <small>Sinkron task baru otomatis tiap 5 detik · Klik item untuk lihat detail task.</small>
            </div>
            <button type="button" className="ko-notif-close" onClick={() => setMenuOpen(false)} aria-label="Tutup">
              <AppIcon name="close" size={14} />
            </button>
          </div>

          {setupIncomplete && setupSummary && (
            <div className="ko-notif-setup-box">
              <div className="ko-notif-setup-head">
                <IconLabel icon="alert" size={14}>Setup Awal Wajib</IconLabel>
                <span className="ko-notif-setup-badge">
                  {singleIncompleteFloor
                    ? `${singleIncompleteFloor.shortLabel} · ${singleIncompleteFloor.doneCount}/${singleIncompleteFloor.totalCount}`
                    : `${setupSummary.doneCount}/${setupSummary.totalCount}`}
                </span>
              </div>
              <div className="ko-notif-setup-floors">
                {setupSummary.incompleteFloors.map((fl) => (
                  <div key={fl.floor} className="ko-notif-setup-floor-row">
                    <span className="ko-notif-setup-fl-tag">{fl.shortLabel}</span>
                    <small>
                      Belum lengkap:{' '}
                      <b>{fl.missingItems.map((m) => m.title.replace(/\s+Lt\.\s*[12]$/, '')).join(', ')}</b>
                    </small>
                  </div>
                ))}
              </div>
              {onOpenKoneksiSetting && (
                <button
                  type="button"
                  className="ko-notif-setup-btn"
                  title={
                    singleIncompleteFloor
                      ? `Lengkapi konfigurasi ${singleIncompleteFloor.label} di Setting → Koneksi`
                      : 'Lengkapi konfigurasi wajib di Setting → Koneksi'
                  }
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenKoneksiSetting(singleIncompleteFloor?.floor ?? setupSummary.incompleteFloors[0]?.floor);
                  }}
                >
                  <AppIcon name="plug" size={14} />
                  <span>Lengkapi</span>
                </button>
              )}
            </div>
          )}

          <div className="ko-notif-prefs">
            <label className="ko-notif-chk">
              <input type="checkbox" checked={soundEnabled} onChange={(e) => onToggleSound(e.target.checked)} />
              <IconLabel icon="volume" size={14}>Suara Ping Task Baru</IconLabel>
            </label>

            {perm === 'granted' ? (
              <label className="ko-notif-chk">
                <input type="checkbox" checked={desktopEnabled} onChange={(e) => onToggleDesktop(e.target.checked)} />
                <IconLabel icon="monitor" size={14}>Notifikasi Browser Desktop</IconLabel>
              </label>
            ) : perm === 'default' ? (
              <div className="ko-notif-perm-row">
                <IconLabel icon="monitor" size={14}>Notifikasi Browser belum aktif</IconLabel>
                <button type="button" className="ko-sim-primary" onClick={() => void handleEnableDesktop()}>
                  Aktifkan
                </button>
              </div>
            ) : perm === 'denied' ? (
              <small className="ko-notif-perm-warn">
                <IconLabel icon="alert" size={13}>Izin notifikasi browser diblokir di pengaturan browser.</IconLabel>
              </small>
            ) : null}

            <div className="ko-notif-menu-acts">
              <button
                type="button"
                className="ko-notif-kanban-btn"
                title="Buka papan Kanban untuk memantau seluruh task"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenKanban();
                }}
              >
                <AppIcon name="kanban" size={14} />
                <span>Buka Kanban</span>
              </button>
            </div>
          </div>

          <div className="ko-notif-list-wrap">
            <div className="ko-notif-list-head">
              <span className="ko-notif-list-title">
                Task Masuk ({recentAlerts.length})
              </span>
              <span
                className={`ko-notif-list-badge ${
                  unreadCount > 0 ? 'unread' : recentAlerts.length > 0 ? 'read' : 'empty'
                }`}
              >
                {unreadCount > 0
                  ? `${unreadCount} belum dibaca`
                  : recentAlerts.length > 0
                    ? 'Semua dibaca'
                    : 'Kosong'}
              </span>
            </div>
            <div className="ko-notif-list-acts">
              <button
                type="button"
                className="ko-notif-act-read"
                onClick={onMarkAllRead}
                disabled={unreadCount === 0}
                title={
                  unreadCount > 0
                    ? `Tandai ${unreadCount} notifikasi sebagai sudah dibaca`
                    : 'Semua notifikasi sudah dibaca'
                }
              >
                <AppIcon name="check" size={14} />
                <span>Tandai dibaca</span>
              </button>
              <button
                type="button"
                className="ko-notif-act-clear"
                onClick={onClearAlerts}
                disabled={recentAlerts.length === 0}
                title={
                  recentAlerts.length > 0
                    ? 'Bersihkan seluruh riwayat notifikasi task'
                    : 'Tidak ada notifikasi untuk dibersihkan'
                }
              >
                <AppIcon name="trash" size={14} />
                <span>Clear</span>
              </button>
            </div>
            {recentAlerts.length > 0 ? (
              <ul className="ko-notif-list">
                {recentAlerts.slice(0, 12).map((a) => {
                  const isRead = readKeys.has(getAmoraAlertKey(a));
                  return (
                    <li key={a.alertId} className={`ko-notif-item ${isRead ? 'is-read' : 'is-unread'}`}>
                      <div className="ko-notif-item-card">
                        <button
                          type="button"
                          className="ko-notif-item-main"
                          onClick={() => {
                            onMarkOneRead(a);
                            setMenuOpen(false);
                            onSelectTask(a);
                          }}
                        >
                          <div className="ko-notif-item-top">
                            <span className={`ko-notif-status-dot ${isRead ? 'read' : 'unread'}`} aria-hidden="true" />
                            <b>{a.ticketId || (a.externalId ? `#${a.externalId}` : 'AMORA')}</b>
                            <span className={`ko-task-kind ${a.kind}`}>{KIND_BADGE[a.kind] || 'TASK'}</span>
                            <span className={`ko-notif-state-pill ${isRead ? 'read' : 'unread'}`}>
                              {isRead ? <IconLabel icon="check" size={11} gap={3}>Dibaca</IconLabel> : 'Belum dibaca'}
                            </span>
                            <time>{formatJakartaTime(new Date(a.at))} WIB</time>
                          </div>
                          <p>{a.title}</p>
                          <small className="ko-notif-item-floor">Lt.{a.floor} · {a.appName}</small>
                        </button>
                        {!isRead && (
                          <button
                            type="button"
                            className="ko-notif-read-btn"
                            title="Tandai task ini sudah dibaca"
                            onClick={(e) => {
                              e.stopPropagation();
                              onMarkOneRead(a);
                            }}
                          >
                            <AppIcon name="check" size={13} />
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="ko-notif-empty">Belum ada notifikasi task baru Amora.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function AmoraTaskToastStack({
  toasts,
  desktopEnabled,
  soundEnabled,
  onEnableDesktop,
  onDismissToast,
  onSelectTask,
  onOpenKanban,
}: {
  toasts: AmoraTaskAlert[];
  desktopEnabled: boolean;
  soundEnabled: boolean;
  onEnableDesktop: (perm: DesktopPermissionState) => void;
  onDismissToast: (alertId: string) => void;
  onSelectTask: (alert: AmoraTaskAlert) => void;
  onOpenKanban: () => void;
}) {
  const [perm, setPerm] = useState<DesktopPermissionState>(getDesktopPermissionState);
  const toastCtx = useToast();
  const prevIdsRef = useRef<string[]>([]);
  const handlersRef = useRef({ onEnableDesktop, onDismissToast, onSelectTask, onOpenKanban });
  handlersRef.current = { onEnableDesktop, onDismissToast, onSelectTask, onOpenKanban };

  useEffect(() => {
    if (!toastCtx) return;
    const visible = toasts.slice(0, 3);
    const nextIds = visible.map((a) => `amora-${a.alertId}`);
    for (const oldId of prevIdsRef.current) {
      if (!nextIds.includes(oldId)) {
        toastCtx.dismissToast(oldId);
      }
    }
    prevIdsRef.current = nextIds;

    for (const a of visible) {
      const variant = a.kind === 'error' ? 'error' : a.kind === 'bug' ? 'warning' : 'info';
      toastCtx.upsertToast(`amora-${a.alertId}`, {
        message: `${a.ticketId || (a.externalId ? `#${a.externalId}` : 'AMORA')}: ${a.title}`,
        variant,
        durationMs: 4000,
        onDismiss: () => handlersRef.current.onDismissToast(a.alertId),
        content: (
          <div className="ko-toast-rich">
            <div className="ko-toast-rich-head">
              <span className="ko-toast-rich-title">
                <AppIcon name="inbox" size={15} />
                <strong>Task Baru dari Amora</strong>
                <span className="ko-toast-kind-pill">{KIND_BADGE[a.kind] || 'TASK'}</span>
              </span>
            </div>
            <div className="ko-toast-rich-meta">
              <strong>{a.ticketId || (a.externalId ? `#${a.externalId}` : 'AMORA')}</strong>
              <span>·</span>
              <span>Lt.{a.floor} · {a.appName}</span>
              <span>·</span>
              <time>{formatJakartaTime(new Date(a.at))} WIB</time>
              {soundEnabled && <AppIcon name="volume" size={13} />}
            </div>
            <div className="ko-toast-text">{a.title}</div>
            <div className="ko-toast-actions">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handlersRef.current.onDismissToast(a.alertId);
                  handlersRef.current.onSelectTask(a);
                }}
              >
                <AppIcon name="eye" size={13} />
                <span>Lihat Task</span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handlersRef.current.onDismissToast(a.alertId);
                  handlersRef.current.onOpenKanban();
                }}
              >
                <AppIcon name="kanban" size={13} />
                <span>Kanban</span>
              </button>
              {perm === 'default' && desktopEnabled && (
                <button
                  type="button"
                  onClick={async (e) => {
                    e.stopPropagation();
                    const res = await requestDesktopNotificationPermission();
                    setPerm(res);
                    handlersRef.current.onEnableDesktop(res);
                  }}
                >
                  <AppIcon name="bell" size={13} />
                  <span>Notif Desktop</span>
                </button>
              )}
            </div>
          </div>
        ),
      });
    }
  }, [toastCtx, toasts, perm, desktopEnabled, soundEnabled]);

  useEffect(() => {
    if (!toastCtx) return;
    return () => {
      for (const id of prevIdsRef.current) toastCtx.dismissToast(id);
      prevIdsRef.current = [];
    };
  }, [toastCtx]);

  return null;
}
