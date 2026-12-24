import { useEffect, useState } from 'react';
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
  onToggleSound,
  onToggleDesktop,
  onMarkOneRead,
  onMarkAllRead,
  onClearAlerts,
  onSelectTask,
  onOpenKanban,
}: Omit<Props, 'toasts' | 'onDismissToast'>) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [perm, setPerm] = useState<DesktopPermissionState>(getDesktopPermissionState);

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
        className={`ko-sim-toggle ko-notif-bell${unreadCount > 0 ? ' has-unread' : ''}${menuOpen ? ' is-open' : ''}`}
        aria-expanded={menuOpen}
        aria-label="Notifikasi task baru Amora"
        title="Notifikasi task baru Amora, suara ping & notifikasi browser"
        onClick={() => {
          const next = !menuOpen;
          setMenuOpen(next);
          if (soundEnabled && next) {
            playPingSound('request');
          }
        }}
      >
        <span className="ko-pill-lbl">{soundEnabled ? '🔔' : '🔕'} Notifikasi</span>
        <span className="ko-pill-meta">
          {unreadCount > 0
            ? `${unreadCount} baru`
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
              ✕
            </button>
          </div>

          <div className="ko-notif-prefs">
            <label className="ko-notif-chk">
              <input type="checkbox" checked={soundEnabled} onChange={(e) => onToggleSound(e.target.checked)} />
              <span>🔊 Suara Ping Task Baru</span>
            </label>

            {perm === 'granted' ? (
              <label className="ko-notif-chk">
                <input type="checkbox" checked={desktopEnabled} onChange={(e) => onToggleDesktop(e.target.checked)} />
                <span>🖥 Notifikasi Browser Desktop</span>
              </label>
            ) : perm === 'default' ? (
              <div className="ko-notif-perm-row">
                <span>🖥 Notifikasi Browser belum aktif</span>
                <button type="button" className="ko-sim-primary" onClick={() => void handleEnableDesktop()}>
                  Aktifkan
                </button>
              </div>
            ) : perm === 'denied' ? (
              <small className="ko-notif-perm-warn">⚠ Izin notifikasi browser diblokir di pengaturan browser.</small>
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
                <span aria-hidden="true">🗂️</span>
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
                <span aria-hidden="true">✓</span>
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
                <span aria-hidden="true">🗑</span>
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
                              {isRead ? '✓ Dibaca' : 'Belum dibaca'}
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
                            ✓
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
  if (toasts.length === 0) return null;

  return (
    <div className="ko-amora-toast-stack" aria-live="polite" aria-label="Notifikasi Task Baru Amora">
      {toasts.slice(0, 3).map((a) => (
        <div key={a.alertId} className="ko-amora-toast">
          <div className="ko-amora-toast-head">
            <div className="ko-amora-toast-title">
              <span className="ko-amora-toast-ico" aria-hidden="true">📥</span>
              <b>Task Baru dari Amora</b>
              <span className={`ko-task-kind ${a.kind}`}>{KIND_BADGE[a.kind] || 'TASK'}</span>
            </div>
            <button
              type="button"
              className="ko-amora-toast-close"
              onClick={() => onDismissToast(a.alertId)}
              aria-label="Tutup notifikasi"
            >
              ✕
            </button>
          </div>
          <div className="ko-amora-toast-meta">
            <b>{a.ticketId || (a.externalId ? `#${a.externalId}` : 'AMORA')}</b>
            <span>·</span>
            <span>Lt.{a.floor} · {a.appName}</span>
            <span>·</span>
            <time>{formatJakartaTime(new Date(a.at))} WIB</time>
            {soundEnabled && <span title="Suara ping aktif">🔊</span>}
          </div>
          <p className="ko-amora-toast-body">{a.title}</p>
          <div className="ko-amora-toast-acts">
            <button
              type="button"
              className="ko-sim-primary"
              onClick={() => {
                onDismissToast(a.alertId);
                onSelectTask(a);
              }}
            >
              👁 Lihat Task
            </button>
            <button
              type="button"
              onClick={() => {
                onDismissToast(a.alertId);
                onOpenKanban();
              }}
            >
              🗂️ Kanban
            </button>
            {perm === 'default' && desktopEnabled && (
              <button
                type="button"
                className="ko-toast-desk-btn"
                onClick={async () => {
                  const res = await requestDesktopNotificationPermission();
                  setPerm(res);
                  onEnableDesktop(res);
                }}
              >
                🔔 Notif Desktop
              </button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
