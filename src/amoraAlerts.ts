export interface AmoraTaskAlert {
  alertId: string;
  ticketId: string | null;
  externalId: string | null;
  appKey: string;
  appName: string;
  floor: 1 | 2;
  pdam: string;
  kind: 'request' | 'bug' | 'error' | string;
  title: string;
  source: string;
  origin?: string;
  at: string;
}

export type DesktopPermissionState = 'unsupported' | 'default' | 'granted' | 'denied';

const KEY_SOUND = 'kantor-ai-notif-sound';
const KEY_DESKTOP = 'kantor-ai-notif-desktop';
const KEY_SEEN = 'kantor-ai-seen-amora-alerts';
const KEY_READ = 'kantor-ai-read-amora-alerts';

export function getAmoraAlertKey(a: Pick<AmoraTaskAlert, 'ticketId' | 'alertId'>): string {
  return a.ticketId || a.alertId;
}

export function loadReadAlertKeys(): Set<string> {
  try {
    const raw = localStorage.getItem(KEY_READ);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

export function saveReadAlertKeys(keys: Set<string>): void {
  try {
    localStorage.setItem(KEY_READ, JSON.stringify([...keys].slice(-120)));
  } catch {
    /* abaikan */
  }
}

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => undefined);
  }
  return sharedAudioCtx;
}

export function getSoundEnabled(): boolean {
  try {
    return localStorage.getItem(KEY_SOUND) !== '0';
  } catch {
    return true;
  }
}

export function setSoundEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(KEY_SOUND, enabled ? '1' : '0');
  } catch {
    /* abaikan */
  }
}

export function getDesktopNotifEnabled(): boolean {
  try {
    return localStorage.getItem(KEY_DESKTOP) !== '0';
  } catch {
    return true;
  }
}

export function setDesktopNotifEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(KEY_DESKTOP, enabled ? '1' : '0');
  } catch {
    /* abaikan */
  }
}

export function getDesktopPermissionState(): DesktopPermissionState {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return 'unsupported';
  return Notification.permission as DesktopPermissionState;
}

export async function requestDesktopNotificationPermission(): Promise<DesktopPermissionState> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return 'unsupported';
  try {
    const res = await Notification.requestPermission();
    return res as DesktopPermissionState;
  } catch {
    return getDesktopPermissionState();
  }
}

/** Mainkan bunyi ping lembut (chime dua/tiga nada) menggunakan Web Audio API. */
export function playPingSound(kind: 'request' | 'bug' | 'error' | string = 'request'): boolean {
  const ctx = getAudioContext();
  if (!ctx) return false;
  try {
    const now = ctx.currentTime;
    const notes =
      kind === 'error'
        ? [880, 1174.66, 1396.91] // A5 -> D6 -> F6 (urgent)
        : kind === 'bug'
          ? [783.99, 1046.5] // G5 -> C6
          : [1046.5, 1318.51]; // C6 -> E6 (normal chime)

    notes.forEach((freq, idx) => {
      const start = now + idx * 0.11;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.14, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.34);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.36);
    });
    return true;
  } catch {
    return false;
  }
}

export function showDesktopTaskNotification(
  alerts: AmoraTaskAlert[],
  onSelectAlert?: (alert: AmoraTaskAlert) => void,
): boolean {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return false;
  if (Notification.permission !== 'granted' || alerts.length === 0) return false;
  try {
    const first = alerts[0]!;
    const title =
      alerts.length === 1
        ? `📥 Task Baru Amora · Lt.${first.floor} (${first.ticketId || `#${first.externalId || ''}`})`
        : `📥 ${alerts.length} Task Baru dari Amora`;
    const body =
      alerts.length === 1
        ? `${first.appName} — ${first.title}`
        : `${first.title} (+${alerts.length - 1} task lainnya)`;
    const notif = new Notification(title, {
      body,
      icon: '/logo-aurora.png',
      tag: `kantor-ai-amora-${first.alertId}`,
    });
    notif.onclick = () => {
      try {
        window.focus();
      } catch {
        /* abaikan */
      }
      onSelectAlert?.(first);
      notif.close();
    };
    window.setTimeout(() => notif.close(), 9000);
    return true;
  } catch {
    return false;
  }
}

export function loadSeenAlertKeys(): Set<string> {
  try {
    const raw = localStorage.getItem(KEY_SEEN);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

export function saveSeenAlertKeys(keys: Set<string>): void {
  try {
    localStorage.setItem(KEY_SEEN, JSON.stringify([...keys].slice(-120)));
  } catch {
    /* abaikan */
  }
}
