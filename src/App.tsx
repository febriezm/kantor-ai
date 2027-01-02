import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { GAYA, KAMERA_SUTRADARA, KAMERA_ZOOM, KANTOR, TAMPIL_PEMILIH_GAYA } from './config';
import { DAFTAR_GAYA, KUNCI_SIMPAN, cariGaya, gayaAwal, type GayaId } from './gaya/daftar';
import { IDLE_LABEL, idleAt, isNight, lapseAt, missionBoard, officeDesks, params as readParams, type DeskState, type IdleSpot } from './office';
import { resolveActorThinkLabel, resolveLiveReactionBadge, type ActorLiveReaction } from './actorExpressions';
import type { CeoSeatSpot } from './ceoWalk';
import AiChatWidget, { type AgentChatAction } from './AiChatWidget';
import AiSettingCard, { type AiAutoSwapConfig, type AiModelOption, type AiSettingsState } from './AiSettingCard';
import { AmoraBellControl, AmoraTaskToastStack } from './AmoraTaskAlerts';
import {
  getAmoraAlertKey,
  getDesktopNotifEnabled,
  getSoundEnabled,
  loadReadAlertKeys,
  loadSeenAlertKeys,
  playPingSound,
  saveReadAlertKeys,
  saveSeenAlertKeys,
  setDesktopNotifEnabled,
  setSoundEnabled,
  showDesktopTaskNotification,
  type AmoraTaskAlert,
} from './amoraAlerts';
import AuthGate, { type AuthSessionState } from './AuthGate';
import AutoNotice from './AutoNotice';
import { ConfirmProvider, useConfirm } from './ConfirmDialog';
import HarvestMoonDialog from './HarvestMoonDialog';
import type { CreateTaskPayload } from './CreateTaskModal';
import { AppIcon, IconLabel, type AppIconName } from './Icons';
import KanbanModal from './KanbanModal';
import { evaluateInitialSetup } from './setupChecklist';
import SimPanel, {
  type ConnectionTestResult,
  type ExecutionStatus,
  type FloorAccessState,
  type IntegrationStatus,
  type KnowledgeDoc,
} from './SimPanel';
import { useToast } from './ToastContext';
import type { CustomSkillItem, SkillFormPayload } from './SkillsTab';
import {
  APP_CATALOG,
  JAKARTA_TIMEZONE,
  OWNER_LABEL,
  STAGE_INFO,
  applyWorkflowToDesks,
  clarifyTicket,
  clearAnomalies,
  confirmDbAdjusted,
  createInitialSimState,
  createTicket,
  deleteManualTicket,
  findApp,
  formatAnomalyDateTime,
  formatJakartaTime,
  getAnomalyRoomTarget,
  getClockPartsInZone,
  moveTicketStage,
  parseReportSections,
  roleKeyForApp,
  simulationBoard,
  summarizeLatestAnomalies,
  ticketKanbanColumn,
  type ActorDeskPhase,
  type AnomalyRoomTarget,
  type TaskChecklistItem,
  type WorkflowStage,
} from './workflow';

const OfficeScene = lazy(() => import('./OfficeScene'));

const hm = (d: Date) => formatJakartaTime(d);

export default function App() {
  return (
    <ConfirmProvider>
      <AppContent />
    </ConfirmProvider>
  );
}

function AppContent() {
  const confirm = useConfirm();
  const toastCtx = useToast();
  const p = useMemo(() => readParams(new URLSearchParams(location.search)), []);
  const [now, setNow] = useState(() => new Date());
  const [t, setT] = useState(0);
  const [open, setOpen] = useState<DeskState | null>(null);
  const drive = useRef<((t: number) => void) | null>(null);
  const anchors = useRef(new Map<string, HTMLElement>());
  const boardAnchor = useRef<HTMLElement | null>(null);
  const [gaya, setGaya] = useState<GayaId>(() => {
    let simpanan: string | null = null;
    try {
      simpanan = localStorage.getItem(KUNCI_SIMPAN);
    } catch {
      /* penyimpanan diblokir: pakai config */
    }
    return gayaAwal(new URLSearchParams(location.search).get('gaya'), simpanan, GAYA);
  });
  useEffect(() => {
    document.body.dataset.gaya = gaya;
    return () => {
      delete document.body.dataset.gaya;
    };
  }, [gaya]);
  const [pilihBuka, setPilihBuka] = useState(false);
  const [simOpen, setSimOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [settingTabReq, setSettingTabReq] = useState<{ tab: 'ai' | 'providers' | 'koneksi' | 'skills' | 'knowledge'; seq: number } | null>(null);
  const [kanbanOpen, setKanbanOpen] = useState(false);
  const [setupModalOpen, setSetupModalOpen] = useState(false);
  const [createModalReq, setCreateModalReq] = useState<number | null>(null);
  const [diffModalReq, setDiffModalReq] = useState<{ ticketId: string; seq: number } | null>(null);
  const [commentModalReq, setCommentModalReq] = useState<{ ticketId: string; seq: number } | null>(null);
  const [notifMenuReq, setNotifMenuReq] = useState<{ open: boolean; seq: number } | null>(null);
  const [ceoMode, setCeoMode] = useState(false);
  const [ceoView, setCeoView] = useState<'first' | 'third'>('third');
  const [ceoFloorReq, setCeoFloorReq] = useState<{ floor: 1 | 2; seq: number } | null>(null);
  const [ceoSitReq, setCeoSitReq] = useState<{ action: 'sit' | 'stand' | 'toggle'; seq: number } | null>(null);
  const [ceoTelemetry, setCeoTelemetry] = useState<{
    floor: 1 | 2;
    room: string;
    onStairs: boolean;
    nearActorKey: string | null;
    nearActorDist: number;
    nearBoard: boolean;
    nearSeat: CeoSeatSpot | null;
    seatedSeat: CeoSeatSpot | null;
  }>({
    floor: 1,
    room: 'Ruang Kerja Utama',
    onStairs: false,
    nearActorKey: null,
    nearActorDist: 999,
    nearBoard: false,
    nearSeat: null,
    seatedSeat: null,
  });
  const [ceoTalkKey, setCeoTalkKey] = useState<string | null>(null);
  const [ceoTalkMessages, setCeoTalkMessages] = useState<{ role: 'ceo' | 'actor'; text: string }[]>([]);
  const [ceoTalkDraft, setCeoTalkDraft] = useState('');
  const [ceoTalkBusy, setCeoTalkBusy] = useState(false);
  const [ceoSprintOn, setCeoSprintOn] = useState(false);
  const ceoPadRef = useRef({ forward: 0, strafe: 0, turn: 0, run: false });
  ceoPadRef.current.run = ceoSprintOn;
  const [anomaliOpen, setAnomaliOpen] = useState(false);
  const [missionOpen, setMissionOpen] = useState(false);
  const [missionFilter, setMissionFilter] = useState<'all' | 'masuk' | 'progress' | 'selesai'>('all');
  const [sim, setSim] = useState(createInitialSimState);
  const [workerOnline, setWorkerOnline] = useState(false);
  const [integrations, setIntegrations] = useState<IntegrationStatus | null>(null);
  const [execution, setExecution] = useState<ExecutionStatus | null>(null);
  const [aiSettings, setAiSettings] = useState<AiSettingsState | null>(null);
  const [aiModels, setAiModels] = useState<AiModelOption[]>([]);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [knowledgeDocs, setKnowledgeDocs] = useState<KnowledgeDoc[]>([]);
  const [skills, setSkills] = useState<CustomSkillItem[]>([]);
  const [skillsBusy, setSkillsBusy] = useState(false);
  const [skillsNotice, setSkillsNotice] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [connectionTest, setConnectionTest] = useState<ConnectionTestResult | null>(null);
  const [connectionTestBusy, setConnectionTestBusy] = useState(false);
  const [floorAccess, setFloorAccess] = useState<FloorAccessState | null>(null);
  const [amoraAlerts, setAmoraAlerts] = useState<AmoraTaskAlert[]>([]);
  const [amoraToasts, setAmoraToasts] = useState<AmoraTaskAlert[]>([]);
  const [readAlertKeys, setReadAlertKeys] = useState<Set<string>>(loadReadAlertKeys);
  const [soundEnabled, setSoundEnabledState] = useState<boolean>(getSoundEnabled);
  const [desktopNotifEnabled, setDesktopNotifEnabledState] = useState<boolean>(getDesktopNotifEnabled);
  const seenAlertKeysRef = useRef<Set<string> | null>(null);
  const amoraBootCheckedRef = useRef(false);
  const setupPromptedScopesRef = useRef<Set<string>>(new Set());
  const soundEnabledRef = useRef(soundEnabled);
  const desktopEnabledRef = useRef(desktopNotifEnabled);
  soundEnabledRef.current = soundEnabled;
  desktopEnabledRef.current = desktopNotifEnabled;

  useEffect(() => {
    // Timer & hover-pause dikelola global oleh ToastProvider
  }, []);
  const [auditBusy, setAuditBusy] = useState(false);
  const [rustrakBusy, setRustrakBusy] = useState(false);
  const [anomAlertPop, setAnomAlertPop] = useState(false);
  const [roomFocus, setRoomFocus] = useState<AnomalyRoomTarget | null>(null);
  const [floorView, setFloorView] = useState<1 | 2 | 'all'>(1);
  const [actorDeskPhases, setActorDeskPhases] = useState<Record<string, ActorDeskPhase>>({});
  const [actorReactions, setActorReactions] = useState<Record<string, ActorLiveReaction | null>>({});
  const actorDeskPhasesRef = useRef<Record<string, ActorDeskPhase>>({});
  const [preparingActors, setPreparingActors] = useState<string[]>([]);
  const [backendPendingActors, setBackendPendingActors] = useState<string[]>([]);
  const [pendingExecTicketId, setPendingExecTicketId] = useState<string | null>(null);
  const [authSession, setAuthSession] = useState<AuthSessionState>({
    checked: false,
    authRequired: false,
    authenticated: true,
    usernameRequired: false,
    username: null,
  });
  const readyWaitersRef = useRef<Map<string, Set<() => void>>>(new Map());
  const sceneMountedRef = useRef(false);
  const prevAnomAlertRef = useRef('');
  const anomAlertSig = sim.anomalies
    .filter((a) => (floorView === 'all' || findApp(a.appKey).floor === floorView) && a.count > 0)
    .map((a) => `${a.id}:${a.count}`)
    .join('|');

  useEffect(() => {
    if (!anomAlertSig) {
      prevAnomAlertRef.current = '';
      setAnomAlertPop(false);
      return;
    }
    if (anomAlertSig !== prevAnomAlertRef.current) {
      prevAnomAlertRef.current = anomAlertSig;
      setAnomAlertPop(true);
      const id = window.setTimeout(() => setAnomAlertPop(false), 900);
      return () => window.clearTimeout(id);
    }
  }, [anomAlertSig]);
  const effectivePreparing = useMemo(
    () => [...new Set([...preparingActors, ...backendPendingActors])],
    [preparingActors, backendPendingActors],
  );

  const handleActorDeskPhaseChange = (nextPhases: Record<string, ActorDeskPhase>) => {
    actorDeskPhasesRef.current = nextPhases;
    setActorDeskPhases(nextPhases);
    for (const [k, phase] of Object.entries(nextPhases)) {
      if (phase === 'ready') {
        const set = readyWaitersRef.current.get(k);
        if (set) {
          for (const done of [...set]) done();
        }
      }
    }
    if (!p.lapse && !p.rec) {
      fetch('/api/actors/desk-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phases: nextPhases }),
      }).catch(() => undefined);
    }
  };

  const releasePreparingActor = (actorKey: string) => {
    setPreparingActors((prev) => prev.filter((k) => k !== actorKey));
  };

  const waitForActorDeskReady = (actorKey: string, timeoutMs = 6500): Promise<void> => {
    if (!actorKey || p.lapse || p.rec) return Promise.resolve();
    setPreparingActors((prev) => (prev.includes(actorKey) ? prev : [...prev, actorKey]));
    if (actorDeskPhasesRef.current[actorKey] === 'ready') return Promise.resolve();
    if (!sceneMountedRef.current) {
      return new Promise((r) => window.setTimeout(r, 1200));
    }
    return new Promise((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        const set = readyWaitersRef.current.get(actorKey);
        if (set) {
          set.delete(finish);
          if (set.size === 0) readyWaitersRef.current.delete(actorKey);
        }
        resolve();
      };
      const timer = window.setTimeout(finish, timeoutMs);
      let set = readyWaitersRef.current.get(actorKey);
      if (!set) {
        set = new Set();
        readyWaitersRef.current.set(actorKey, set);
      }
      set.add(finish);
      if (actorDeskPhasesRef.current[actorKey] === 'ready') finish();
    });
  };

  const callWorker = async (path: string, body?: unknown) => {
    const res = await fetch(path, body === undefined ? undefined : {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (res.status === 401) {
      setAuthSession((prev) => ({ ...prev, checked: true, authRequired: true, authenticated: false }));
    }
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      if (data?.floorAccess) setFloorAccess(data.floorAccess);
      const err = new Error(data?.error || `HTTP ${res.status}`) as Error & { status?: number; data?: unknown };
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  };

  useEffect(() => {
    let alive = true;
    fetch('/api/auth/session')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!alive) return;
        if (d && typeof d.authRequired === 'boolean') {
          setAuthSession({
            checked: true,
            authRequired: d.authRequired,
            authenticated: Boolean(d.authenticated),
            usernameRequired: Boolean(d.usernameRequired),
            username: d.username ?? null,
            expiresAt: d.expiresAt ?? null,
          });
        } else {
          setAuthSession((prev) => ({ ...prev, checked: true, authRequired: false, authenticated: true }));
        }
      })
      .catch(() => {
        if (alive) setAuthSession((prev) => ({ ...prev, checked: true, authRequired: false, authenticated: true }));
      });
    return () => {
      alive = false;
    };
  }, []);

  const handleAuthLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    } catch {
      /* abaikan error jaringan */
    }
    setupPromptedScopesRef.current.clear();
    setSetupModalOpen(false);
    toastCtx?.dismissToast('setup-required');
    try {
      window.sessionStorage.removeItem('kantor-ai-setup-dismissed-v1');
      window.sessionStorage.removeItem('kantor-ai-setup-dismissed-v1-1');
      window.sessionStorage.removeItem('kantor-ai-setup-dismissed-v1-2');
      window.sessionStorage.removeItem('kantor-ai-setup-dismissed-v1-all');
    } catch {
      /* abaikan error penyimpanan */
    }
    setAuthSession((prev) => ({ ...prev, checked: true, authenticated: false }));
  };

  const setupScopeKey = String(floorView);
  const setupDismissKey = `kantor-ai-setup-dismissed-v1-${setupScopeKey}`;

  const setupSummary = useMemo(
    () => (workerOnline && integrations ? evaluateInitialSetup(integrations, floorView) : null),
    [workerOnline, integrations, floorView],
  );

  const openKoneksiSetting = (targetFloor?: 1 | 2) => {
    const resolvedFloor =
      targetFloor ?? (setupSummary && setupSummary.incompleteFloors.length === 1 ? setupSummary.incompleteFloors[0]!.floor : undefined);
    if (resolvedFloor === 1 || resolvedFloor === 2) {
      setFloorView(resolvedFloor);
    }
    setSetupModalOpen(false);
    setSimOpen(false);
    setKanbanOpen(false);
    setSettingTabReq({ tab: 'koneksi', seq: Date.now() });
    setAiOpen(true);
    toastCtx?.dismissToast('setup-required');
  };

  const dismissSetupModal = () => {
    setSetupModalOpen(false);
    try {
      window.sessionStorage.setItem(setupDismissKey, '1');
    } catch {
      /* abaikan */
    }
  };

  useEffect(() => {
    if (p.lapse || p.rec) return;
    if (!authSession.checked || (authSession.authRequired && !authSession.authenticated)) return;
    if (!workerOnline || !setupSummary) return;

    if (setupSummary.allReady) {
      setupPromptedScopesRef.current.delete(setupScopeKey);
      toastCtx?.dismissToast('setup-required');
      setSetupModalOpen(false);
      try {
        window.sessionStorage.removeItem(setupDismissKey);
      } catch {
        /* abaikan */
      }
      return;
    }

    if (aiOpen) return;

    if (!setupPromptedScopesRef.current.has(setupScopeKey)) {
      setupPromptedScopesRef.current.add(setupScopeKey);
      let wasDismissed = false;
      try {
        wasDismissed = window.sessionStorage.getItem(setupDismissKey) === '1';
      } catch {
        /* abaikan */
      }
      if (!wasDismissed) {
        setSetupModalOpen(true);
      }
      const singleFl = setupSummary.incompleteFloors.length === 1 ? setupSummary.incompleteFloors[0]! : null;
      const missingText = setupSummary.incompleteFloors
        .map((fl) => `${fl.shortLabel}: ${fl.missingItems.map((m) => m.title.replace(/\s+Lt\.\s*[12]$/, '')).join(', ')}`)
        .join(' · ');
      toastCtx?.upsertToast('setup-required', {
        variant: 'warning',
        durationMs: 9000,
        message: `Setup Awal Wajib (${singleFl ? singleFl.label : 'Per Lantai'}): Lengkapi ${missingText} di menu Setting → Koneksi.`,
        content: (
          <div className="ko-toast-rich">
            <div className="ko-toast-rich-head">
              <span className="ko-toast-rich-title">
                <AppIcon name="alert" size={15} />
                <strong>
                  {singleFl
                    ? `Pengaturan Awal Wajib · ${singleFl.shortLabel}`
                    : 'Pengaturan Awal Wajib Belum Lengkap'}
                </strong>
              </span>
            </div>
            <div className="ko-toast-text">
              Silakan lengkapi: <b>{missingText}</b> di menu <b>Setting → Koneksi</b>.
            </div>
            <div className="ko-toast-actions">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  openKoneksiSetting(singleFl?.floor ?? setupSummary.incompleteFloors[0]?.floor);
                }}
              >
                <AppIcon name="settings" size={13} />
                <span>Buka Setting → Koneksi</span>
              </button>
            </div>
          </div>
        ),
      });
    }
  }, [p.lapse, p.rec, authSession.checked, authSession.authRequired, authSession.authenticated, workerOnline, setupScopeKey, setupDismissKey, setupSummary, aiOpen, toastCtx]);

  const currentFloorNum = floorView === 2 ? 2 : 1;
  const isFloorAiReady = (fl: 1 | 2) =>
    Boolean(
      aiSettings?.floorReadiness?.[String(fl) as '1' | '2']?.ready ||
        (aiSettings?.account?.signedIn && !aiSettings?.loginSession?.active),
    );
  const floorEngineReady =
    floorView === 'all'
      ? Boolean(aiSettings?.floorReadiness?.['1']?.ready || aiSettings?.floorReadiness?.['2']?.ready)
      : Boolean(aiSettings?.floorReadiness?.[String(currentFloorNum) as '1' | '2']?.ready);
  const aiLockedNow = Boolean(
    workerOnline && aiSettings && !floorEngineReady && (!aiSettings.account?.signedIn || aiSettings.loginSession?.active),
  );
  const floorKeyLockedForView = Boolean(
    workerOnline &&
      (floorView === 'all'
        ? floorAccess?.floors && Object.values(floorAccess.floors).some((f) => f.required && !f.unlocked)
        : floorAccess?.floors?.[String(currentFloorNum)]?.required &&
          !floorAccess.floors[String(currentFloorNum)].unlocked),
  );

  const handleAuditAnomali = async (targetAppKey?: string) => {
    const key = typeof targetAppKey === 'string' && targetAppKey ? targetAppKey : floorView === 2 ? 'akuntansi' : 'inventori';
    const targetFl = findApp(key).floor as 1 | 2;
    const flAuth = floorAccess?.floors?.[String(targetFl)];
    const auditAiLocked = Boolean(workerOnline && aiSettings && !isFloorAiReady(targetFl));
    if (auditBusy || auditAiLocked || (workerOnline && flAuth?.required && !flAuth.unlocked)) {
      if (auditAiLocked) {
        setSyncNotice(`Engine AI Lantai ${targetFl} belum siap. Login Antigravity atau pilih provider di Setting → Providers.`);
      } else if (flAuth?.required && !flAuth.unlocked) {
        setSyncNotice(`🔑 Akses Lantai ${targetFl} terkunci. Masukkan Key Lantai ${targetFl} di panel Maintenance PDAM.`);
        setSimOpen(true);
      }
      return;
    }
    const anomActor = roleKeyForApp('anomali', key);
    const anomLabel = OWNER_LABEL[anomActor] ?? 'Anomali';
    setAuditBusy(true);
    setSyncNotice(`${anomLabel} menuju meja & diam sejenak sebelum memeriksa database...`);
    await waitForActorDeskReady(anomActor);
    setSyncNotice(`Memeriksa database via ${key === 'akuntansi' ? 'MCP Akuntansi' : 'sp_simentor_anomali'}...`);
    callWorker('/api/anomalies/audit', { appKey: key })
      .then((d) => {
        setWorkerOnline(true);
        if (d?.state) setSim(d.state);
        if (d?.mode === 'mcp_live') {
          const total = d?.mcp?.totalCount ?? 0;
          setSyncNotice(total === 0 ? 'Audit selesai: Database aman (0 anomali).' : `Audit selesai: ${total} temuan anomali.`);
        } else {
          setSyncNotice(`Audit HTTP MCP gagal: ${d?.mcp?.reason ?? 'Koneksi MCP gagal'}`);
        }
      })
      .catch((err: unknown) => {
        const st = (err as { status?: number })?.status;
        if (st && st >= 400 && st < 500) {
          setSyncNotice(err instanceof Error ? err.message : 'Permintaan cek anomali ditolak.');
          if (st === 403) setSimOpen(true);
        } else {
          setWorkerOnline(false);
          setSyncNotice('Backend API / MCP belum merespons. Pastikan server aktif ("npm run dev" atau "npm start").');
        }
      })
      .finally(() => {
        releasePreparingActor(anomActor);
        setAuditBusy(false);
      });
  };

  const handleSyncRustrak = async (floorOverride?: 1 | 2) => {
    if (rustrakBusy) return;
    const targetFl: 1 | 2 = floorOverride ?? (floorView === 1 ? 1 : 2);
    const appKey = targetFl === 2 ? 'akuntansi' : 'inventori';
    const flAuth = floorAccess?.floors?.[String(targetFl)];
    if (workerOnline && flAuth?.required && !flAuth.unlocked) {
      setSimOpen(true);
      setSyncNotice(`Akses Lantai ${targetFl} terkunci. Masukkan Key Lantai ${targetFl} dulu.`);
      return;
    }
    if (!workerOnline) {
      setSyncNotice('Worker backend belum aktif.');
      return;
    }
    const anomActor = roleKeyForApp('anomali', appKey);
    const anomLabel = OWNER_LABEL[anomActor] ?? 'Anomali';
    setRustrakBusy(true);
    setSyncNotice(`${anomLabel} memeriksa isu baru dari Rustrak & meringkas replay...`);
    try {
      await waitForActorDeskReady(anomActor);
      const res = await callWorker('/api/rustrak/sync', { floor: targetFl });
      if (res?.state) setSim(res.state);
      if (res?.rustrak) setIntegrations((prev) => (prev ? { ...prev, rustrak: res.rustrak } : prev));
      setSyncNotice(res?.message || `Sinkronisasi Rustrak Lt.${targetFl} selesai.`);
    } catch (err) {
      setSyncNotice(err instanceof Error ? err.message : 'Gagal menarik isu Rustrak.');
    } finally {
      releasePreparingActor(anomActor);
      setRustrakBusy(false);
    }
  };

  const handleResolveRustrakIssue = async (ticketId: string) => {
    if (!workerOnline) {
      setSyncNotice('Worker backend belum aktif.');
      return;
    }
    try {
      const res = await callWorker('/api/rustrak/resolve', { ticketId });
      if (res?.state) setSim(res.state);
      setSyncNotice(res?.ok ? `Issue Rustrak untuk ${ticketId} ditandai Resolved.` : (res?.error || 'Gagal resolve issue di Rustrak.'));
    } catch (err) {
      setSyncNotice(err instanceof Error ? err.message : 'Gagal resolve issue di Rustrak.');
    }
  };

  const handleClearAnomali = async () => {
    if (auditBusy) return;
    const clearAppKey = floorView === 2 ? 'akuntansi' : floorView === 1 ? 'inventori' : undefined;
    const scopeLabel = clearAppKey ? findApp(clearAppKey).nama : 'semua aplikasi';
    const ok = await confirm({
      title: 'Bersihkan Data Temuan Anomali?',
      message: `Seluruh daftar temuan anomali untuk ${scopeLabel} akan dihapus dari tampilan dan database.`,
      confirmLabel: 'Ya, Bersihkan',
    });
    if (!ok) return;
    setAuditBusy(true);
    callWorker('/api/anomalies/clear', { appKey: clearAppKey })
      .then((d) => {
        setWorkerOnline(true);
        if (d?.state) setSim(d.state);
        setRoomFocus(null);
        setSyncNotice(
          clearAppKey
            ? `Data temuan anomali ${findApp(clearAppKey).nama} dibersihkan.`
            : 'Seluruh data temuan anomali dibersihkan dari tampilan & storage.',
        );
      })
      .catch(() => {
        setSim((prev) => clearAnomalies(prev, clearAppKey));
        setRoomFocus(null);
        setSyncNotice('Data temuan anomali dibersihkan.');
      })
      .finally(() => setAuditBusy(false));
  };

  useEffect(() => {
    if (p.lapse || p.rec) return;
    if (!authSession.checked || (authSession.authRequired && !authSession.authenticated)) return;
    let alive = true;
    const syncOnce = async () => {
      try {
        const data = await callWorker('/api/state?ui=1');
        if (!alive) return;
        setWorkerOnline(true);
        if (data?.state) setSim(data.state);
        if (data?.integrations) setIntegrations(data.integrations);
        if (data?.execution) setExecution(data.execution);
        if (data?.ai) setAiSettings(data.ai);
        if (data?.floorAccess) setFloorAccess(data.floorAccess);
        if (Array.isArray(data?.pendingActors)) setBackendPendingActors(data.pendingActors);
        if (Array.isArray(data?.amoraAlerts)) {
          const incoming = data.amoraAlerts as AmoraTaskAlert[];
          setAmoraAlerts(incoming);
          if (!seenAlertKeysRef.current) {
            seenAlertKeysRef.current = loadSeenAlertKeys();
          }
          const seen = seenAlertKeysRef.current;
          const isInitialBoot = !amoraBootCheckedRef.current;
          amoraBootCheckedRef.current = true;
          const nowMs = Date.now();
          const fresh: AmoraTaskAlert[] = [];
          let seenDirty = false;
          for (const al of incoming) {
            const k = al.ticketId || al.alertId;
            if (seen.has(k)) continue;
            seen.add(k);
            seenDirty = true;
            const ageMs = nowMs - Date.parse(al.at);
            if (!isInitialBoot || (Number.isFinite(ageMs) && ageMs <= 120_000)) {
              fresh.push(al);
            }
          }
          if (seenDirty) saveSeenAlertKeys(seen);
          if (fresh.length > 0) {
            setAmoraToasts((prev) => [...fresh, ...prev].slice(0, 4));
            if (soundEnabledRef.current) {
              playPingSound(fresh[0]?.kind || 'request');
            }
            if (desktopEnabledRef.current) {
              showDesktopTaskNotification(fresh, (picked) => selectTaskFromAlert(picked));
            }
          }
        }
      } catch {
        if (alive) setWorkerOnline(false);
      }
    };
    syncOnce();
    fetch('/api/ai/settings')
      .then((r) => (r.ok ? r.json() : null))
      .then((a) => {
        if (!alive) return;
        if (a?.ai) setAiSettings(a.ai);
        if (Array.isArray(a?.models)) setAiModels(a.models);
      })
      .catch(() => undefined);
    fetch('/api/knowledge')
      .then((r) => (r.ok ? r.json() : null))
      .then((k) => {
        if (!alive || !k) return;
        if (k.docs) setKnowledgeDocs(k.docs);
      })
      .catch(() => undefined);
    fetch('/api/skills')
      .then((r) => (r.ok ? r.json() : null))
      .then((sk) => {
        if (!alive || !sk) return;
        if (Array.isArray(sk.skills)) setSkills(sk.skills);
      })
      .catch(() => undefined);
    const pollMs = execution?.status === 'running' || effectivePreparing.length > 0 ? 350 : 2000;
    const id = window.setInterval(syncOnce, pollMs);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [p.lapse, p.rec, execution?.status, effectivePreparing.length, authSession.checked, authSession.authRequired, authSession.authenticated]);

  useEffect(() => {
    if (!aiOpen || p.lapse || p.rec) return;
    let alive = true;
    const syncQuota = () => {
      fetch('/api/ai/settings?refresh=1')
        .then((r) => (r.ok ? r.json() : null))
        .then((a) => {
          if (!alive || !a) return;
          if (a.ai) setAiSettings(a.ai);
          if (Array.isArray(a.models)) setAiModels(a.models);
        })
        .catch(() => undefined);
    };
    syncQuota();
    const ms = aiSettings?.loginSession?.active ? 1000 : 8000;
    const id = window.setInterval(syncQuota, ms);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [aiOpen, p.lapse, p.rec, aiSettings?.loginSession?.active]);
  const gantiGaya = (id: GayaId) => {
    setGaya(id);
    setPilihBuka(false);
    try {
      localStorage.setItem(KUNCI_SIMPAN, id);
    } catch {
      /* abaikan */
    }
    const q = new URLSearchParams(location.search);
    q.set('gaya', id);
    history.replaceState(null, '', `${location.pathname}?${q}`);
  };
  const g = cariGaya(gaya);

  // Scene time (agents walking, bubbles) and, with ?timelapse=1, the office clock. ?rekam=1: window.__koFrame(t).
  useEffect(() => {
    if (p.rec) {
      const w = window as unknown as { __koFrame?: (t: number) => boolean };
      w.__koFrame = (x: number) => {
        flushSync(() => setT(x));
        drive.current?.(x);
        return !!drive.current;
      };
      return () => void delete w.__koFrame;
    }
    const start = performance.now();
    const id = window.setInterval(() => {
      setT((performance.now() - start) / 1000);
      setNow(new Date());
    }, 100);
    return () => window.clearInterval(id);
  }, [p.rec]);

  const wibClock = getClockPartsInZone(now, JAKARTA_TIMEZONE);
  const lapse = p.lapse ? lapseAt(t) : null;
  const time = lapse?.time ?? p.time ?? wibClock.hm;
  const executingTicketId = pendingExecTicketId ?? (execution?.status === 'running' ? execution.runningTicketId : null);
  const desks = applyWorkflowToDesks(
    officeDesks(wibClock.isoDay, time, p.alwaysWork),
    sim,
    p.lapse || p.rec,
    now.getTime(),
    !p.lapse && !p.rec ? { phases: actorDeskPhases, preparingActors: effectivePreparing, executingTicketId } : undefined,
  );
  const floorApp = floorView === 2 ? findApp('akuntansi') : floorView === 1 ? findApp('inventori') : null;
  const floorScopeShort = floorApp ? `Lt. ${floorApp.floor} · ${floorApp.key === 'akuntansi' ? 'Akuntansi' : 'Inventori'}` : 'Semua Lantai';
  const simBoard = !p.lapse && !p.rec ? simulationBoard(sim, floorView) : null;
  const scopedAnomalies = floorView === 'all' ? sim.anomalies : sim.anomalies.filter((a) => findApp(a.appKey).floor === floorView);
  const board = simBoard ?? missionBoard(desks);
  const night = isNight(time);
  const withBubble = desks.filter((d) => d.bubble && (floorView === 'all' || d.desk.floor === floorView));
  const spotKey = withBubble.length ? withBubble[Math.floor(t / 2.5) % withBubble.length]!.desk.key : null;
  const visibleDesks = floorView === 'all' ? desks : desks.filter((d) => d.desk.floor === floorView);
  const workingDesks = visibleDesks.filter((d) => ['kerja', 'laporan', 'belajar', 'meeting'].includes(d.doing.activity));
  const idleDesks = visibleDesks.filter((d) => d.doing.activity === 'siaga');
  const selectTicketDirect = (id: string, appFloor?: 1 | 2) => {
    if (appFloor) setFloorView((prev) => (prev === 'all' ? 'all' : appFloor));
    setSim((s) => ({ ...s, enabled: true, activeTicketId: id }));
    if (workerOnline) {
      callWorker('/api/tickets/select', { id })
        .then((d) => d?.state && setSim(d.state))
        .catch(() => undefined);
    }
  };
  const markOneAlertRead = (alert: AmoraTaskAlert) => {
    const k = getAmoraAlertKey(alert);
    setReadAlertKeys((prev) => {
      if (prev.has(k)) return prev;
      const next = new Set(prev);
      next.add(k);
      saveReadAlertKeys(next);
      return next;
    });
  };
  const markAllAlertsRead = () => {
    setReadAlertKeys((prev) => {
      const next = new Set(prev);
      for (const al of amoraAlerts) next.add(getAmoraAlertKey(al));
      saveReadAlertKeys(next);
      return next;
    });
  };
  const clearAllAlerts = async () => {
    if (workerOnline) {
      await callWorker('/api/amora/alerts/clear', {}).catch(() => undefined);
    }
    setAmoraAlerts([]);
    setAmoraToasts([]);
    setReadAlertKeys(new Set());
    saveReadAlertKeys(new Set());
  };
  const selectTaskFromAlert = (alert: AmoraTaskAlert) => {
    markOneAlertRead(alert);
    const targetId = alert.ticketId;
    if (targetId) {
      selectTicketDirect(targetId, alert.floor);
      setKanbanOpen(false);
      setAiOpen(false);
      setSimOpen(true);
    } else {
      setSimOpen(false);
      setAiOpen(false);
      setKanbanOpen(true);
    }
  };
  const handleSelectTicket = (id: string) => {
    const nextId = sim.activeTicketId === id ? null : id;
    if (nextId) {
      const tk = sim.tickets.find((x) => x.id === nextId);
      if (tk) {
        const fl = findApp(tk.appKey).floor;
        setFloorView((prev) => (prev === 'all' ? 'all' : fl));
      }
    }
    setSim((s) => ({ ...s, enabled: true, activeTicketId: nextId }));
    if (workerOnline) {
      callWorker('/api/tickets/select', { id: nextId ?? '' })
        .then((d) => d?.state && setSim(d.state))
        .catch(() => undefined);
    }
  };
  const executeTicket = async (ticketId: string, focusChecklist?: TaskChecklistItem[]) => {
    if (pendingExecTicketId) return;
    const tk = sim.tickets.find((x) => x.id === ticketId);
    const tkFloor = (tk ? findApp(tk.appKey).floor : currentFloorNum) as 1 | 2;
    if (workerOnline && aiSettings && !isFloorAiReady(tkFloor)) {
      setSyncNotice(`Engine AI Lantai ${tkFloor} belum siap. Login Antigravity atau pilih provider di Setting → Providers.`);
      return;
    }
    const ownerStage = tk && tk.stage !== 'done' ? (tk.stage === 'pm_clarify' ? 'intake_pm' : tk.stage) : null;
    const ownerActor = tk && ownerStage ? roleKeyForApp(STAGE_INFO[ownerStage].owner, tk.appKey) : null;
    setPendingExecTicketId(ticketId);
    try {
      if (ownerActor) await waitForActorDeskReady(ownerActor);
      const d = await callWorker('/api/tickets/execute', {
        ticketId,
        ...(focusChecklist?.length ? { focusChecklist } : {}),
      });
      setWorkerOnline(true);
      if (d?.state) setSim(d.state);
      if (d?.execution) setExecution(d.execution);
    } catch (err: unknown) {
      const st = (err as { status?: number })?.status;
      if (st && st >= 400 && st < 500) {
        setSyncNotice(err instanceof Error ? err.message : 'Akses eksekusi ditolak.');
      } else {
        setWorkerOnline(false);
        setExecution({
          status: 'error',
          runningTicketId: null,
          lastTicketId: ticketId,
          startedAt: null,
          finishedAt: Date.now(),
          lastMessage: 'Backend API tidak merespons. Pastikan server aktif ("npm run dev" atau "npm start").',
          conversationId: null,
          feed: [],
          repo: null,
        });
      }
    } finally {
      if (ownerActor) releasePreparingActor(ownerActor);
      setPendingExecTicketId(null);
    }
  };

  const clarifyAndExecuteTicket = async (ticketId: string, clarification: string) => {
    const cleanPrompt = clarification.trim();
    if (!cleanPrompt || pendingExecTicketId || aiLockedNow) return;
    const tk = sim.tickets.find((x) => x.id === ticketId);
    const pmActor = tk ? roleKeyForApp('pm', tk.appKey) : 'pm';
    if (!workerOnline) {
      setSim((s) => clarifyTicket(s, { ticketId, clarification: cleanPrompt, time: hm(now) }));
      setSyncNotice(`🔁 Prompt lanjutan ${ticketId} ditambahkan.`);
      return;
    }
    setPendingExecTicketId(ticketId);
    try {
      const clarified = await callWorker('/api/tickets/clarify', { ticketId, clarification: cleanPrompt });
      if (clarified?.state) setSim(clarified.state);
      await waitForActorDeskReady(pmActor);
      const d = await callWorker('/api/tickets/execute', { ticketId });
      if (d?.state) setSim(d.state);
      if (d?.execution) setExecution(d.execution);
    } catch (err: unknown) {
      setSyncNotice(err instanceof Error ? err.message : `Gagal memproses prompt lanjutan ${ticketId}.`);
    } finally {
      releasePreparingActor(pmActor);
      setPendingExecTicketId(null);
    }
  };
  const stopExecution = () => {
    callWorker('/api/tickets/execute/stop', {})
      .then((d) => {
        if (d?.state) setSim(d.state);
        if (d?.execution) setExecution(d.execution);
      })
      .catch(() => undefined);
  };
  const deleteTicket = async (ticketId: string) => {
    const tk = sim.tickets.find((x) => x.id === ticketId);
    if (!tk) return;
    if (tk.externalId) {
      setSyncNotice('Task sinkronisasi Amora hanya dapat dihapus langsung di aplikasi Amora.');
      return;
    }
    const ok = await confirm({
      title: `Hapus Task Manual ${tk.id}?`,
      message: `Task "${tk.title}" akan dihapus dari Mission Board.`,
      detail: 'Hanya task yang dibuat lewat + Buat Task yang bisa dihapus dari Kantor AI.',
      confirmLabel: 'Ya, Hapus Task',
      tone: 'danger',
    });
    if (!ok) return;
    if (workerOnline) {
      callWorker('/api/tickets/delete', { ticketId })
        .then((d) => {
          if (d?.state) setSim(d.state);
          setAmoraAlerts((prev) => prev.filter((a) => a.ticketId !== ticketId));
          setAmoraToasts((prev) => prev.filter((t) => t.ticketId !== ticketId));
          setSyncNotice(d?.ok ? `Task ${ticketId} berhasil dihapus.` : d?.error || 'Gagal menghapus task.');
        })
        .catch(() => setSyncNotice('Gagal menghapus task.'));
    } else {
      const res = deleteManualTicket(sim, ticketId, hm(now));
      if (res.deleted) {
        setSim(res.state);
        setAmoraAlerts((prev) => prev.filter((a) => a.ticketId !== ticketId));
        setAmoraToasts((prev) => prev.filter((t) => t.ticketId !== ticketId));
        setSyncNotice(`Task ${ticketId} berhasil dihapus.`);
      } else if (res.reason) {
        setSyncNotice(res.reason);
      }
    }
  };
  const moveTicketToStage = (ticketId: string, stage: WorkflowStage) => {
    if (workerOnline) {
      callWorker('/api/tickets/stage', { ticketId, stage })
        .then((d) => {
          if (d?.state) setSim(d.state);
          if (d?.amoraSync && !d.amoraSync.ok && d.amoraSync.skipped !== 'non_amora') {
            setSyncNotice(`Kolom dipindah, namun sync status Amora gagal: ${d.amoraSync.error || d.amoraSync.skipped}`);
          } else if (d?.amoraSync?.ok && !d.amoraSync.skipped) {
            setSyncNotice(`Status ${ticketId} tersinkron ke Amora (${d.amoraSync.status?.amoraStatus || stage}).`);
          }
        })
        .catch((err: unknown) => {
          setSyncNotice(err instanceof Error ? err.message : 'Gagal memindahkan kolom task.');
        });
    } else {
      const out = moveTicketStage(sim, ticketId, stage, hm(now));
      if (out.moved) setSim(out.state);
      else if (out.reason) setSyncNotice(out.reason);
    }
  };
  const unlockFloorHandler = async (floorNum: number, key: string, operator?: string) => {
    try {
      const res = await callWorker('/api/floors/unlock', { floor: floorNum, key, operator });
      if (res?.floorAccess) setFloorAccess(res.floorAccess);
      setSyncNotice(`🔓 Akses Lantai ${floorNum} berhasil dibuka${res?.operator ? ` (${res.operator})` : ''}.`);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : `Key Lantai ${floorNum} salah.` };
    }
  };
  const lockFloorHandler = async (floorTarget: number | 'all') => {
    try {
      const res = await callWorker('/api/floors/lock', { floor: floorTarget });
      if (res?.floorAccess) setFloorAccess(res.floorAccess);
      setSyncNotice(floorTarget === 'all' ? '🔒 Semua lantai dikunci.' : `🔒 Akses Lantai ${floorTarget} dikunci.`);
    } catch {
      /* abaikan */
    }
  };

  useEffect(() => {
    if (!aiOpen && !simOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || kanbanOpen) return;
      if (document.querySelector('.ko-diff-overlay, .ko-confirm-overlay, .ko-create-overlay')) return;
      if (aiOpen) setAiOpen(false);
      else if (simOpen) setSimOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [aiOpen, simOpen, kanbanOpen]);
  const createTaskHandler = (inp: CreateTaskPayload) => {
    if (aiLockedNow) return;
    if (workerOnline) {
      callWorker('/api/tickets', inp)
        .then((d) => {
          if (d?.state) setSim(d.state);
          setSyncNotice('Task baru berhasil ditambahkan ke Kanban Board.');
        })
        .catch(() => undefined);
    } else {
      setSim((s) => createTicket(s, { ...inp, time: hm(now) }));
      setSyncNotice('Task baru berhasil ditambahkan ke Kanban Board.');
    }
  };
  const uploadAttachmentsHandler = async (
    files: { name: string; dataBase64: string; mimeType?: string; size?: number }[],
    targetAppKey?: string,
  ) => {
    const effApp = targetAppKey || (floorView === 2 ? 'akuntansi' : 'inventori');
    const effFloor = findApp(effApp).floor;
    const res = await callWorker('/api/attachments/upload', { files, appKey: effApp, floor: effFloor });
    if (!res?.ok || !Array.isArray(res.attachments)) {
      throw new Error(res?.error || 'Upload lampiran gagal');
    }
    return res.attachments;
  };
  const latar = g.latar && (night ? g.latar.malam : g.latar.siang);
  const boardCountF1 = simBoard ? Math.min(simBoard.tickets.filter((tk) => tk.floor === 1).length, 8) : Math.min(board.items.length, 8);
  const boardCountF2 = simBoard ? Math.min(simBoard.tickets.filter((tk) => tk.floor === 2).length, 8) : Math.min(board.items.length, 8);

  if (!authSession.checked && !p.rec) {
    return (
      <div className="ko" data-night={night || !!g.malam || undefined} data-gaya={gaya}>
        <div className="ko-loading">Memeriksa keamanan sesi…</div>
      </div>
    );
  }

  const handleTestConnections = () => {
    if (!workerOnline) {
      setSyncNotice('Jalankan "npm run dev" atau "npm start" untuk menguji koneksi MCP, Amora & Skills.');
      return;
    }
    if (connectionTestBusy) return;
    setConnectionTestBusy(true);
    callWorker('/api/connections/test', {})
      .then((d: ConnectionTestResult) => {
        if (d?.ok) {
          setConnectionTest(d);
          setSyncNotice(
            d.allOk
              ? `Semua koneksi aktif & terhubung (${d.testedAt}).`
              : `Hasil tes (${d.testedAt}): sebagian koneksi perlu dicek.`,
          );
        } else {
          setSyncNotice('Tes koneksi gagal dijalankan.');
        }
      })
      .catch((e) => setSyncNotice(`Tes koneksi gagal: ${e instanceof Error ? e.message : 'Error'}`))
      .finally(() => setConnectionTestBusy(false));
  };

  const resolveChatTargetTicket = (requestedId?: string) => {
    if (requestedId) {
      const exact = sim.tickets.find((tk) => tk.id.toUpperCase() === requestedId.toUpperCase());
      if (exact) return exact;
    }
    if (sim.activeTicketId) {
      const cur = sim.tickets.find((tk) => tk.id === sim.activeTicketId);
      if (cur) return cur;
    }
    const floorList = floorView === 'all' ? sim.tickets : sim.tickets.filter((tk) => findApp(tk.appKey).floor === floorView);
    return floorList[0] ?? sim.tickets[0] ?? null;
  };

  const handleChatActions = (actions: AgentChatAction[]) => {
    for (const act of actions) {
      switch (act.type) {
        case 'close_all_panels':
          setKanbanOpen(false);
          setSimOpen(false);
          setAiOpen(false);
          setSetupModalOpen(false);
          setPilihBuka(false);
          setOpen(null);
          setRoomFocus(null);
          setNotifMenuReq({ open: false, seq: Date.now() });
          break;
        case 'lock_dashboard':
          if (authSession.authRequired && authSession.authenticated) {
            void handleAuthLogout();
          } else {
            setSyncNotice('Server berjalan tanpa mode AuthGate aktif.');
          }
          break;
        case 'switch_floor':
          if (act.floor) {
            setFloorView(act.floor);
            if (roomFocus && act.floor !== 'all' && roomFocus.floor !== act.floor) setRoomFocus(null);
          }
          break;
        case 'open_kanban':
          setKanbanOpen(true);
          setSimOpen(false);
          setAiOpen(false);
          break;
        case 'close_kanban':
          setKanbanOpen(false);
          break;
        case 'open_create_task':
          setKanbanOpen(true);
          setSimOpen(false);
          setAiOpen(false);
          setCreateModalReq(Date.now());
          break;
        case 'open_setting':
          if (act.tab) setSettingTabReq({ tab: act.tab, seq: Date.now() });
          setAiOpen(true);
          setSimOpen(false);
          setKanbanOpen(false);
          break;
        case 'close_setting':
          setAiOpen(false);
          break;
        case 'test_connections':
          setSettingTabReq({ tab: 'koneksi', seq: Date.now() });
          setAiOpen(true);
          setSimOpen(false);
          setKanbanOpen(false);
          handleTestConnections();
          break;
        case 'open_setup_modal':
          if (setupSummary && !setupSummary.allReady) {
            setSetupModalOpen(true);
          } else {
            setSettingTabReq({ tab: 'koneksi', seq: Date.now() });
            setAiOpen(true);
            setSyncNotice('Pengaturan Awal Wajib pada lantai ini sudah lengkap!');
          }
          break;
        case 'close_setup_modal':
          dismissSetupModal();
          break;
        case 'open_maintenance':
          setSimOpen(true);
          setAiOpen(false);
          setKanbanOpen(false);
          break;
        case 'close_maintenance':
          setSimOpen(false);
          break;
        case 'open_anomaly_panel':
          if (act.floor === 1 || act.floor === 2) setFloorView(act.floor);
          setAnomaliOpen(true);
          break;
        case 'close_anomaly_panel':
          setAnomaliOpen(false);
          break;
        case 'focus_anomaly': {
          const targetApp = act.floor === 2 ? 'akuntansi' : act.floor === 1 ? 'inventori' : floorView === 2 ? 'akuntansi' : 'inventori';
          const target = getAnomalyRoomTarget('PDAM Tirta Sukapura', targetApp);
          if (target) {
            setFloorView(target.floor);
            setRoomFocus(target);
            setAnomaliOpen(true);
          }
          break;
        }
        case 'trigger_anomaly':
          void handleAuditAnomali(act.appKey);
          break;
        case 'reset_camera':
          setRoomFocus(null);
          break;
        case 'open_mission_board':
          setMissionOpen(true);
          if (act.missionFilter) setMissionFilter(act.missionFilter);
          break;
        case 'close_mission_board':
          setMissionOpen(false);
          break;
        case 'select_ticket':
          if (act.ticketId) {
            const found = sim.tickets.find((tk) => tk.id === act.ticketId);
            selectTicketDirect(act.ticketId, found ? findApp(found.appKey).floor : undefined);
            setSimOpen(true);
            setKanbanOpen(false);
            setAiOpen(false);
          }
          break;
        case 'open_diff': {
          const floorScoped = floorView === 'all' ? sim.tickets : sim.tickets.filter((tk) => findApp(tk.appKey).floor === floorView);
          const candidate =
            (act.ticketId ? resolveChatTargetTicket(act.ticketId) : null) ??
            (sim.activeTicketId ? sim.tickets.find((tk) => tk.id === sim.activeTicketId && Boolean(tk.devBranch)) : null) ??
            floorScoped.find((tk) => Boolean(tk.devBranch)) ??
            resolveChatTargetTicket(act.ticketId);
          if (candidate && candidate.devBranch) {
            if (sim.activeTicketId !== candidate.id) handleSelectTicket(candidate.id);
            setKanbanOpen(true);
            setSimOpen(false);
            setAiOpen(false);
            setDiffModalReq({ ticketId: candidate.id, seq: Date.now() });
          } else {
            setSyncNotice('Belum ada branch / diff kode pada task lantai ini. Jalankan Eksekusi AI terlebih dahulu.');
          }
          break;
        }
        case 'open_comment': {
          const targetTk = resolveChatTargetTicket(act.ticketId);
          if (targetTk) {
            if (sim.activeTicketId !== targetTk.id) handleSelectTicket(targetTk.id);
            setKanbanOpen(true);
            setSimOpen(false);
            setAiOpen(false);
            setCommentModalReq({ ticketId: targetTk.id, seq: Date.now() });
          } else {
            setKanbanOpen(true);
          }
          break;
        }
        case 'execute_ticket': {
          const targetTk = resolveChatTargetTicket(act.ticketId);
          if (targetTk) {
            if (sim.activeTicketId !== targetTk.id) handleSelectTicket(targetTk.id);
            setSimOpen(true);
            setKanbanOpen(false);
            setAiOpen(false);
            void executeTicket(targetTk.id);
          } else {
            setSyncNotice('Belum ada task aktif untuk dieksekusi.');
          }
          break;
        }
        case 'stop_execution':
          void stopExecution();
          break;
        case 'switch_gaya':
          if (act.gayaId) {
            gantiGaya(act.gayaId as GayaId);
            setPilihBuka(false);
          }
          break;
        case 'open_gaya_menu':
          setPilihBuka(true);
          break;
        case 'close_gaya_menu':
          setPilihBuka(false);
          break;
        case 'open_notif':
          setNotifMenuReq({ open: true, seq: Date.now() });
          break;
        case 'close_notif':
          setNotifMenuReq({ open: false, seq: Date.now() });
          break;
        case 'mark_notif_read':
          markAllAlertsRead();
          break;
        case 'clear_notif':
          void clearAllAlerts();
          break;
        case 'toggle_notif_sound': {
          const nextSound = typeof act.enabled === 'boolean' ? act.enabled : !soundEnabled;
          setSoundEnabledState(nextSound);
          setSoundEnabled(nextSound);
          break;
        }
        case 'open_agent':
          if (act.agentKey) {
            const preferredKey =
              floorView === 2 && !act.agentKey.endsWith('_ak') ? `${act.agentKey}_ak` : act.agentKey;
            const targetDesk =
              desks.find((d) => d.desk.key === preferredKey) ??
              desks.find((d) => d.desk.key === act.agentKey) ??
              null;
            if (targetDesk) {
              if (targetDesk.desk.floor === 2 && floorView === 1) setFloorView(2);
              else if (targetDesk.desk.floor === 1 && floorView === 2) setFloorView(1);
              setOpen(targetDesk);
            }
          }
          break;
        case 'close_agent':
          setOpen(null);
          break;
        case 'enter_ceo_mode':
          setCeoMode(true);
          if (act.ceoView) setCeoView(act.ceoView);
          setSimOpen(false);
          setKanbanOpen(false);
          setAiOpen(false);
          setSetupModalOpen(false);
          setRoomFocus(null);
          break;
        case 'exit_ceo_mode':
          setCeoMode(false);
          setCeoTalkKey(null);
          break;
        case 'set_ceo_view':
          if (act.ceoView) {
            setCeoMode(true);
            setCeoView(act.ceoView);
          }
          break;
      }
    }
  };

  const enterCeoMode = () => {
    setCeoMode(true);
    setSimOpen(false);
    setKanbanOpen(false);
    setAiOpen(false);
    setSetupModalOpen(false);
    setRoomFocus(null);
    setOpen(null);
    setCeoTalkKey(null);
  };

  const exitCeoMode = () => {
    setCeoMode(false);
    setCeoTalkKey(null);
    setCeoTalkMessages([]);
    setCeoTalkDraft('');
    ceoPadRef.current = { forward: 0, strafe: 0, turn: 0, run: false };
    setCeoSprintOn(false);
  };

  const jumpCeoToFloor = (fl: 1 | 2) => {
    setFloorView(fl);
    setCeoFloorReq({ floor: fl, seq: Date.now() });
  };

  const openCeoActorTalk = (actorKey: string) => {
    const found = desks.find((d) => d.desk.key === actorKey);
    if (!found) return;
    setCeoTalkKey(actorKey);
    setCeoTalkDraft('');
    const idleNote =
      found.doing.activity === 'siaga'
        ? IDLE_LABEL[idleAt(found.desk.key, t).spot]
        : found.doing.label;
    setCeoTalkMessages([
      {
        role: 'actor',
        text: `Selamat datang di Lantai ${found.desk.floor ?? 1}, Pak/Bu CEO! Saya ${found.agen.nama} (${found.agen.tugas}). Status saya saat ini: ${idleNote}. Ada arahan atau yang ingin ditanyakan?`,
      },
    ]);
  };

  const sendCeoActorMessage = async (textOverride?: string) => {
    if (!ceoTalkKey || ceoTalkBusy) return;
    const found = desks.find((d) => d.desk.key === ceoTalkKey);
    if (!found) return;
    const msg = String(textOverride ?? ceoTalkDraft).trim();
    if (!msg) return;
    if (!textOverride) setCeoTalkDraft('');
    setCeoTalkMessages((prev) => [...prev, { role: 'ceo', text: msg }]);
    setCeoTalkBusy(true);
    try {
      const fl = (found.desk.floor ?? 1) as 1 | 2;
      const roleCtxPrompt = [
        `Kamu berperan sebagai ${found.agen.nama} (${found.agen.tugas}) di Lantai ${fl} PT Aurora Tekno Global.`,
        `Aktivitasmu saat ini: "${found.doing.label}".`,
        found.urgent.length ? `Butir mendesak: ${found.urgent.join('; ')}.` : '',
        found.waiting.length ? `Menunggu keputusan: ${found.waiting.join('; ')}.` : '',
        'Pengguna adalah CEO yang baru saja menghampiri kamu di Kantor 3D dan berbicara langsung.',
        'Jawab ringkas (maks 4 kalimat), sopan, akurat sesuai kondisi live workspace di Lantai ini.',
      ]
        .filter(Boolean)
        .join(' ');
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: msg,
          activeFloor: fl,
          systemPrompt: roleCtxPrompt,
          temperature: 0.6,
          history: ceoTalkMessages.slice(-6).map((m) => ({
            role: m.role === 'ceo' ? 'user' : 'assistant',
            text: m.text,
          })),
        }),
      });
      const data = await res.json().catch(() => null);
      const replyText =
        res.ok && data?.ok && data.reply
          ? String(data.reply)
          : `Saat ini saya (${found.agen.nama}) berada pada status "${found.doing.label}". Silakan buka Detail Laporan untuk melihat daftar task lengkap.`;
      setCeoTalkMessages((prev) => [...prev, { role: 'actor', text: replyText }]);
    } catch {
      setCeoTalkMessages((prev) => [
        ...prev,
        {
          role: 'actor',
          text: `Status saya (${found.agen.nama}): ${found.doing.label}. Worker backend belum terhubung untuk respons AI penuh.`,
        },
      ]);
    } finally {
      setCeoTalkBusy(false);
    }
  };

  if (authSession.authRequired && !authSession.authenticated) {
    return (
      <div className="ko" data-night={night || !!g.malam || undefined} data-gaya={gaya}>
        <AuthGate usernameRequired={authSession.usernameRequired} onAuthenticated={(next) => setAuthSession(next)} />
        <div className="ko-bottom-right" style={{ zIndex: 20 }}>
          <AiChatWidget activeFloor={floorView} authenticated={false} />
        </div>
      </div>
    );
  }

  return (
    <div className="ko" data-night={night || !!g.malam || undefined} data-gaya={gaya} style={latar ? { background: latar } : undefined}>
      <div className="ko-stage">
        <Suspense fallback={<div className="ko-loading">Menyiapkan kantor…</div>}>
          <OfficeScene
            desks={desks}
            night={night}
            boardCount={boardCountF1}
            boardCount2={boardCountF2}
            anchors={anchors}
            boardAnchor={boardAnchor}
            cinematic
            director={KAMERA_SUTRADARA}
            idleZoom={KAMERA_ZOOM}
            manual={p.rec}
            drive={drive}
            gaya={gaya}
            handoff={!p.lapse && !p.rec ? sim.handoff : null}
            cameraFocus={roomFocus ? { x: roomFocus.x, z: roomFocus.z, zoom: roomFocus.zoom } : null}
            floorView={floorView}
            preparingActors={effectivePreparing}
            deskPreparation={!p.lapse && !p.rec}
            executingTicketId={executingTicketId}
            executingStartedAt={execution?.status === 'running' ? execution.startedAt : null}
            clockTime={!p.lapse && !p.rec ? wibClock.hms : `${time}:00`}
            onReady={() => {
              sceneMountedRef.current = true;
            }}
            onActorDeskPhaseChange={handleActorDeskPhaseChange}
            onActorLiveReactionChange={setActorReactions}
            onOpenKanban={() => {
              setKanbanOpen(true);
              setSimOpen(false);
              setAiOpen(false);
            }}
            ceoMode={ceoMode}
            ceoView={ceoView}
            ceoFloorReq={ceoFloorReq}
            ceoSitReq={ceoSitReq}
            ceoTalkKey={ceoTalkKey ?? (ceoMode && open ? open.desk.key : null)}
            ceoTalkBusy={ceoTalkBusy}
            ceoPadRef={ceoPadRef}
            onCeoTelemetry={(info) => {
              setCeoTelemetry(info);
            }}
            onCeoInteractActor={openCeoActorTalk}
            onToggleCeoView={() => setCeoView((v) => (v === 'first' ? 'third' : 'first'))}
            onExitCeoMode={exitCeoMode}
          />
        </Suspense>
        {g.tiltShift && <div className="ko-tilt" aria-hidden="true" />}
        <div className="ko-layer">
          {desks.map((d) => {
            const isExecActor = Boolean(
              executingTicketId &&
                (d.doing.activity === 'kerja' || d.doing.activity === 'laporan') &&
                d.doing.label.includes(executingTicketId),
            );
            const elapsedSec =
              isExecActor && execution?.status === 'running' && execution.startedAt
                ? Math.max(0, Math.floor((now.getTime() - execution.startedAt) / 1000))
                : 0;
            return (
              <Tag
                key={d.desk.key}
                d={d}
                quiet={!p.lapse && !p.rec && d.doing.activity === 'siaga'}
                spot={spotKey === d.desk.key}
                idle={d.doing.activity === 'siaga' ? idleAt(d.desk.key, t).spot : null}
                phase={actorDeskPhases[d.desk.key]}
                reaction={actorReactions[d.desk.key] ?? null}
                isExecutingThisActor={isExecActor}
                elapsedSec={elapsedSec}
                tickSec={Math.floor(t)}
                refFn={(el) => (el ? anchors.current.set(d.desk.key, el) : anchors.current.delete(d.desk.key))}
                onOpen={() => (ceoMode ? openCeoActorTalk(d.desk.key) : setOpen(d))}
              />
            );
          })}
          <button
            type="button"
            className="ko-board-pin"
            ref={(el) => void (boardAnchor.current = el)}
            onClick={() => {
              setKanbanOpen(true);
              setSimOpen(false);
              setAiOpen(false);
            }}
            title="Buka Kanban Board"
          >
            Kanban Board
          </button>
        </div>
      </div>

      <header className="ko-hud">
        <div className="ko-brand">
          <span className="ko-brand-mark">
            <img className="ko-brand-logo" src="/logo-aurora.png" alt="Logo Aurora" />
            <span className="ko-live" />
          </span>
          <div>
            <b>{KANTOR.nama}</b>
            <small>{KANTOR.subjudul}</small>
          </div>
        </div>
        {!p.rec && (
          <div className="ko-hud-center">
            <div className="ko-floor-switch" role="group" aria-label="Pilih Lantai Kantor">
              <button
                type="button"
                aria-pressed={!ceoMode && floorView === 1}
                onClick={() => {
                  if (ceoMode) jumpCeoToFloor(1);
                  else {
                    setFloorView(1);
                    if (roomFocus && roomFocus.floor !== 1) setRoomFocus(null);
                  }
                }}
              >
                Lt. 1 · Inventori
              </button>
              <button
                type="button"
                aria-pressed={!ceoMode && floorView === 2}
                onClick={() => {
                  if (ceoMode) jumpCeoToFloor(2);
                  else {
                    setFloorView(2);
                    if (roomFocus && roomFocus.floor !== 2) setRoomFocus(null);
                  }
                }}
              >
                Lt. 2 · Akuntansi
              </button>
              {!ceoMode && (
                <button type="button" aria-pressed={floorView === 'all'} onClick={() => setFloorView('all')}>
                  Semua
                </button>
              )}
            </div>
            {!p.lapse && (
              <button
                type="button"
                className={`ko-ceo-enter-btn${ceoMode ? ' is-active' : ''}`}
                onClick={() => (ceoMode ? exitCeoMode() : enterCeoMode())}
                title={ceoMode ? 'Keluar Mode CEO 3D (Esc)' : 'Masuk ke Kantor 3D sebagai CEO (First-Person / Third-Person)'}
              >
                <AppIcon name={ceoMode ? 'close' : 'user'} size={14} />
                <span>{ceoMode ? 'Keluar CEO' : 'Mode CEO 3D'}</span>
              </button>
            )}
          </div>
        )}
        <div className="ko-clock">
          <b>{time.replace(':', '.')}</b>
          <small>{wibClock.indoDateLong} · WIB</small>
        </div>
      </header>

      {lapse && (!p.rec || lapse.inAct < 3) && (
        <p key={lapse.act} className="ko-act" style={p.rec ? { animation: 'none', opacity: Math.max(0, Math.min(1, lapse.inAct * 3, (3 - lapse.inAct) * 2)) } : undefined}>
          {lapse.title}
        </p>
      )}

      {!p.lapse && !p.rec && roomFocus && (
        <div className="ko-focus-pill">
          <IconLabel icon="map-pin" size={13}>
            <>Fokus Ruangan: <b>{roomFocus.roomLabel}</b></>
          </IconLabel>
          <button type="button" onClick={() => setRoomFocus(null)}>
            <IconLabel icon="rotate-ccw" size={13}>Lihat Seluruh Kantor</IconLabel>
          </button>
        </div>
      )}

      {!p.rec && !ceoMode && (() => {
        const { latestByApp: latestAnomsByApp, totalCount: anomalyTotal } = summarizeLatestAnomalies(
          sim.anomalies,
          floorView,
        );
        const hasAuditBatch = scopedAnomalies.length > 0;
        const isCleanAudit = hasAuditBatch && anomalyTotal === 0;
        const hasAnomalyAlert = hasAuditBatch && anomalyTotal > 0;
        return (
          <div className="ko-left-stack">
            <section className="ko-actor-bar" aria-label="Status Actor dan Warna Pakaian">
              <div className="ko-actor-status">
                <div className="ko-actor-line">
                  <span className="ko-actor-lbl ok">Bekerja ({workingDesks.length}):</span>
                  <div className="ko-actor-chips">
                    {workingDesks.length > 0 ? (
                      workingDesks.map((d) => (
                        <button
                          key={d.desk.key}
                          type="button"
                          className="ko-actor-chip"
                          style={{ '--shirt': d.desk.color } as React.CSSProperties}
                          onClick={() => setOpen(d)}
                          title={`${d.agen.nama} · ${d.doing.label}`}
                        >
                          <i />
                          {d.agen.nama}
                        </button>
                      ))
                    ) : (
                      <span className="ko-actor-none">Tidak ada</span>
                    )}
                  </div>
                </div>
                <div className="ko-actor-line">
                  <span className="ko-actor-lbl">Santai ({idleDesks.length}):</span>
                  <div className="ko-actor-chips">
                    {idleDesks.length > 0 ? (
                      idleDesks.map((d) => (
                        <button
                          key={d.desk.key}
                          type="button"
                          className="ko-actor-chip"
                          style={{ '--shirt': d.desk.color } as React.CSSProperties}
                          onClick={() => setOpen(d)}
                          title={`${d.agen.nama} · ${d.doing.label}`}
                        >
                          <i />
                          {d.agen.nama}
                        </button>
                      ))
                    ) : (
                      <span className="ko-actor-none">Tidak ada</span>
                    )}
                  </div>
                </div>
              </div>
              <div className="ko-actor-legend" aria-label="Identitas Warna Pakaian Actor">
                <span className="ko-actor-legend-lbl">
                  Warna Pakaian{floorView === 'all' ? ' (Lt. 1 & Lt. 2)' : ` (Lt. ${floorView})`}:
                </span>
                {visibleDesks.map((d) => (
                  <button
                    key={d.desk.key}
                    type="button"
                    className={`ko-actor-shirt${['kerja', 'laporan', 'belajar', 'meeting'].includes(d.doing.activity) ? ' is-work' : ''}`}
                    style={{ '--shirt': d.desk.color } as React.CSSProperties}
                    onClick={() => setOpen(d)}
                    title={`${d.agen.nama}: ${d.agen.tugas}`}
                  >
                    <i />
                    <span>{d.agen.nama}</span>
                  </button>
                ))}
              </div>
            </section>

            {!p.lapse && (
              <aside
                className={`ko-anomali${anomAlertPop ? ' is-alert-pop' : ''}`}
                data-alert={hasAnomalyAlert ? 'true' : undefined}
                data-clean={isCleanAudit ? 'true' : undefined}
                aria-label="Temuan Anomali PDAM"
              >
            <div className="ko-anomali-head">
              <div className="ko-anomali-title">
                <span className="ko-anomali-dot" />
                <h2>Temuan Anomali</h2>
                <span className="ko-anomali-total">
                  {floorScopeShort} ·{' '}
                  {isCleanAudit ? (
                    <IconLabel icon="check" size={12} gap={3}>Aman · 0 kasus</IconLabel>
                  ) : (
                    `${anomalyTotal} kasus`
                  )}
                  {scopedAnomalies.length > 1 ? ` · ${scopedAnomalies.length} cek` : ''}
                </span>
              </div>
              <div className="ko-anomali-actions">
                {hasAuditBatch && (
                  <button
                    type="button"
                    className="ko-anomali-clear"
                    disabled={auditBusy}
                    onClick={handleClearAnomali}
                    title="Bersihkan daftar & storage hasil anomali"
                  >
                    Clear
                  </button>
                )}
                <button
                  type="button"
                  className="ko-anomali-toggle"
                  aria-expanded={anomaliOpen}
                  onClick={() => setAnomaliOpen((v) => !v)}
                >
                  {anomaliOpen ? 'Tutup' : 'Lihat'}
                </button>
              </div>
            </div>
            {anomaliOpen && (
              <div className="ko-anomali-body">
                {hasAuditBatch ? (
                  <>
                    {scopedAnomalies.map((an) => {
                      const route = getAnomalyRoomTarget(an.pdam, an.appKey);
                      const isFocused = !!(route && roomFocus && roomFocus.pdam === route.pdam && roomFocus.appKey === route.appKey);
                      return (
                        <div
                          key={an.id}
                          className={`ko-anomali-batch${route ? ' clickable' : ''}${isFocused ? ' active' : ''}`}
                          role={route ? 'button' : undefined}
                          tabIndex={route ? 0 : undefined}
                          onClick={
                            route
                              ? () => {
                                  if (!isFocused) setFloorView(route.floor);
                                  setRoomFocus((prev) => (prev?.pdam === route.pdam && prev?.appKey === route.appKey ? null : route));
                                }
                              : undefined
                          }
                          onKeyDown={
                            route
                              ? (e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    if (!isFocused) setFloorView(route.floor);
                                    setRoomFocus((prev) => (prev?.pdam === route.pdam && prev?.appKey === route.appKey ? null : route));
                                  }
                                }
                              : undefined
                          }
                        >
                          <div className="ko-anomali-batch-head">
                            <div className="ko-anomali-batch-top">
                              <b>
                                {an.id} · {findApp(an.appKey).nama}
                                {an.source === 'rustrak' && <span className="ko-rustrak-pill inline">Rustrak → PM</span>}
                              </b>
                              {route ? (
                                <span className={`ko-anomali-route-pill${isFocused ? ' is-on' : ''}`}>
                                  {isFocused ? (
                                    <IconLabel icon="check" size={11} gap={3}>Fokus 3D</IconLabel>
                                  ) : (
                                    <IconLabel icon="map-pin" size={11} gap={3}>Sorot 3D</IconLabel>
                                  )}
                                </span>
                              ) : (
                                <span className="ko-anomali-route-pill muted">Info</span>
                              )}
                            </div>
                            <span>
                              {an.source === 'rustrak' ? 'Laporan Bug' : 'Audit'} {formatAnomalyDateTime(an)} · Dilaporkan ke PM ·{' '}
                              {an.count === 0 ? 'Semua 15 cek normal' : an.source === 'rustrak' ? `Tiket ${an.ticketId || ''} siap review PM` : `${an.count} temuan perlu dicek`}
                            </span>
                            {an.source === 'rustrak' && (an.ticketId || an.replayUrl) && (
                              <div className="ko-anomali-rustrak-acts" onClick={(e) => e.stopPropagation()}>
                                {an.ticketId && (
                                  <button
                                    type="button"
                                    className="ko-rustrak-btn primary"
                                    onClick={() => {
                                      const fl = findApp(an.appKey).floor;
                                      selectTicketDirect(an.ticketId!, fl);
                                      setSimOpen(true);
                                    }}
                                  >
                                    <IconLabel icon="arrow-right" size={11} gap={4}>{`Buka ${an.ticketId}`}</IconLabel>
                                  </button>
                                )}
                                {an.replayUrl && (
                                  <a href={an.replayUrl} target="_blank" rel="noreferrer" className="ko-rustrak-btn">
                                    <IconLabel icon="play" size={11} gap={4}>Tonton Replay</IconLabel>
                                  </a>
                                )}
                              </div>
                            )}
                          </div>
                          <ul>
                            {an.details.map((d, i) => (
                              <li key={i} data-lvl={d.jumlah === 0 ? 'aman' : d.tingkat}>
                                <div className="ko-anomali-row">
                                  <strong>{d.judul}</strong>
                                  <span className="ko-anomali-cnt">{d.jumlah === 0 ? 'Aman' : `${d.jumlah} data`}</span>
                                </div>
                                <p>{d.rincian}</p>
                                <small>Bagian: {d.tabel}</small>
                              </li>
                            ))}
                          </ul>
                        </div>
                      );
                    })}
                    <div className="ko-anomali-footer">
                      <button
                        type="button"
                        className="ko-anomali-audit"
                        disabled={auditBusy || aiLockedNow}
                        onClick={() => handleAuditAnomali()}
                      >
                        {aiLockedNow ? (
                          <IconLabel icon="lock" size={13}>Login Akun Dulu</IconLabel>
                        ) : floorKeyLockedForView ? (
                          <IconLabel icon="key" size={13}>Buka Key Lantai Dulu</IconLabel>
                        ) : auditBusy ? (
                          <IconLabel icon="loader" size={13}>Memeriksa...</IconLabel>
                        ) : (
                          <IconLabel icon="refresh" size={13}>Audit DB Sekarang</IconLabel>
                        )}
                      </button>
                      {integrations?.rustrak?.configured && (
                        <button
                          type="button"
                          className="ko-anomali-audit rustrak"
                          disabled={rustrakBusy || !workerOnline}
                          onClick={() => handleSyncRustrak(floorView === 1 ? 1 : 2)}
                        >
                          <IconLabel icon={rustrakBusy ? 'loader' : 'alert'} size={13}>
                            {rustrakBusy ? 'Cek Rustrak...' : 'Tarik Bug Rustrak'}
                          </IconLabel>
                        </button>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="ko-anomali-empty">
                    <p>
                      Belum ada laporan audit untuk <b>{floorApp ? `${floorApp.nama} (Lt. ${floorApp.floor})` : 'PDAM Tirta Sukapura'}</b>. Pengecekan otomatis berjalan setiap pukul <b>09:00 WIB</b>.
                    </p>
                    {aiLockedNow && (
                      <p className="ko-anomali-note">
                        <IconLabel icon="lock" size={13}>Login akun Antigravity di menu Setting untuk menjalankan cek anomali.</IconLabel>
                      </p>
                    )}
                    {floorKeyLockedForView && !aiLockedNow && (
                      <p className="ko-anomali-note">
                        <IconLabel icon="key" size={13}>Akses lantai terkunci. Klik tombol di bawah atau buka panel Maintenance PDAM untuk memasukkan Key.</IconLabel>
                      </p>
                    )}
                    <AutoNotice as="p" className="ko-anomali-note" durationMs={5000} message={syncNotice} onDone={() => setSyncNotice(null)} />
                    <div className="ko-anomali-footer">
                      <button type="button" className="ko-anomali-audit" disabled={auditBusy || aiLockedNow} onClick={() => handleAuditAnomali()}>
                        {aiLockedNow ? (
                          <IconLabel icon="lock" size={13}>Login Akun Dulu</IconLabel>
                        ) : floorKeyLockedForView ? (
                          <IconLabel icon="key" size={13}>Buka Key Lantai Dulu</IconLabel>
                        ) : auditBusy ? (
                          <IconLabel icon="loader" size={13}>Memeriksa database...</IconLabel>
                        ) : (
                          <IconLabel icon="search" size={13}>Cek Anomali DB</IconLabel>
                        )}
                      </button>
                      {integrations?.rustrak?.configured && (
                        <button
                          type="button"
                          className="ko-anomali-audit rustrak"
                          disabled={rustrakBusy || !workerOnline}
                          onClick={() => handleSyncRustrak(floorView === 1 ? 1 : 2)}
                        >
                          <IconLabel icon={rustrakBusy ? 'loader' : 'alert'} size={13}>
                            {rustrakBusy ? 'Cek Rustrak...' : 'Tarik Bug Rustrak'}
                          </IconLabel>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
              </aside>
            )}
          </div>
        );
      })()}

      {!ceoMode && (
        <aside className={`ko-mini${missionOpen ? '' : ' is-closed'}`}>
        <div className="ko-mini-head">
          <div className="ko-mini-title">
            <h2>Mission Board</h2>
            {simBoard && <span className="ko-mini-badge">{floorScopeShort} · {simBoard.tickets.length} tiket</span>}
          </div>
          <div className="ko-mini-head-acts">
            <button
              type="button"
              className="ko-mini-kanban-btn"
              onClick={() => {
                setKanbanOpen(true);
                setSimOpen(false);
                setAiOpen(false);
              }}
              title="Buka tampilan Kanban Board 4 kolom (To Do, In Progress, Review / QA, Done)"
            >
              <IconLabel icon="kanban" size={13}>Kanban</IconLabel>
            </button>
            <button
              type="button"
              className="ko-mini-toggle"
              aria-expanded={missionOpen}
              onClick={() => setMissionOpen((v) => !v)}
            >
              {missionOpen ? 'Tutup' : 'Buka'}
            </button>
          </div>
        </div>
        {missionOpen && (
          <>
        {simBoard ? (
          simBoard.tickets.length > 0 ? (
            (() => {
              const runningId = execution?.status === 'running' ? execution.runningTicketId : null;
              const isMasuk = (tk: (typeof simBoard.tickets)[number]) => tk.stage === 'intake_pm' && tk.id !== runningId;
              const isProgress = (tk: (typeof simBoard.tickets)[number]) =>
                tk.stage !== 'done' && (tk.stage !== 'intake_pm' || tk.id === runningId);
              const isSelesai = (tk: (typeof simBoard.tickets)[number]) => tk.stage === 'done';
              const countAll = simBoard.tickets.length;
              const countMasuk = simBoard.tickets.filter(isMasuk).length;
              const countProgress = simBoard.tickets.filter(isProgress).length;
              const countSelesai = simBoard.tickets.filter(isSelesai).length;
              const filteredTickets =
                missionFilter === 'masuk'
                  ? simBoard.tickets.filter(isMasuk)
                  : missionFilter === 'progress'
                    ? simBoard.tickets.filter(isProgress)
                    : missionFilter === 'selesai'
                      ? simBoard.tickets.filter(isSelesai)
                      : simBoard.tickets;

              return (
                <>
                  <div className="ko-mini-filters" role="tablist" aria-label="Filter status task">
                    <button type="button" role="tab" aria-selected={missionFilter === 'all'} onClick={() => setMissionFilter('all')}>
                      Semua <span>{countAll}</span>
                    </button>
                    <button type="button" role="tab" aria-selected={missionFilter === 'masuk'} onClick={() => setMissionFilter('masuk')}>
                      Masuk <span>{countMasuk}</span>
                    </button>
                    <button type="button" role="tab" aria-selected={missionFilter === 'progress'} onClick={() => setMissionFilter('progress')}>
                      Progress <span>{countProgress}</span>
                    </button>
                    <button type="button" role="tab" aria-selected={missionFilter === 'selesai'} onClick={() => setMissionFilter('selesai')}>
                      Selesai <span>{countSelesai}</span>
                    </button>
                  </div>
                  {filteredTickets.length > 0 ? (
                    <div className="ko-mini-tasks">
                      {filteredTickets.map((tk) => (
                        <button
                          key={tk.id}
                          type="button"
                          className={`ko-task-card${tk.isActive ? ' active' : ''}`}
                          onClick={() => handleSelectTicket(tk.id)}
                        >
                          <div className="ko-task-top">
                            <span className="ko-task-ids">
                              <b>{tk.id}</b>
                              <em className={`ko-task-kind ${tk.kind}`}>{tk.kind.toUpperCase()}</em>
                              <small>{tk.sourceLabel}</small>
                              {tk.isActive && <em className="ko-task-active-pill">Dipilih</em>}
                            </span>
                            <span className="ko-task-owner" style={{ '--owner': tk.ownerColor } as React.CSSProperties}>
                              <i />
                              {tk.ownerName}
                            </span>
                          </div>
                          <p className="ko-task-title">{tk.title}</p>
                          <div className="ko-task-meta">
                            <span className="ko-task-meta-left">
                              <span>{tk.appName}</span>
                              {tk.devBranch && (
                                <code className="ko-task-branch ko-ico-label compact">
                                  <AppIcon name="git-branch" size={11} />
                                  <span>{tk.devBranch}</span>
                                </code>
                              )}
                              {tk.requiresDbWrite && !tk.dbAdjustedByUser && <span className="ko-task-db-flag">DB Manual</span>}
                            </span>
                            <span className="ko-task-stage">
                              {tk.reworkCount > 0 ? `Revisi ${tk.reworkCount}x · ` : ''}
                              {tk.statusText}
                            </span>
                          </div>
                          <div className="ko-task-prog" aria-hidden="true">
                            <span style={{ width: `${Math.round((tk.step / 9) * 100)}%`, background: tk.ownerColor }} />
                          </div>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <ul>
                      <li>
                        Tidak ada task berstatus{' '}
                        <b>{missionFilter === 'masuk' ? 'Masuk' : missionFilter === 'progress' ? 'On Progress' : 'Selesai'}</b> untuk {floorScopeShort}.
                      </li>
                    </ul>
                  )}
                </>
              );
            })()
          ) : (
            <ul>
              <li>Belum ada task untuk {floorScopeShort}. Klik <b>Kanban</b> untuk membuat task atau hubungkan Amora di <b>Setting → Koneksi</b>.</li>
            </ul>
          )
        ) : board.items.length > 0 ? (
          <ul>
            {board.items.slice(0, 3).map((it, i) => (
              <li key={i}>
                <b style={{ color: it.color }}>{it.name}</b> {it.text}
              </li>
            ))}
          </ul>
        ) : (
          <ul>
            <li>Semua agen sedang santai. Buka <b>Kanban</b> atau <b>Maintenance PDAM</b> untuk memulai task.</li>
          </ul>
        )}
        {board.metrics.length > 0 && (
          <dl>
            {board.metrics.slice(0, 4).map((m, i) => (
              <div key={i}>
                <dd>{m.nilai}</dd>
                <dt>{m.label}</dt>
              </div>
            ))}
          </dl>
        )}
          </>
        )}
        </aside>
      )}

      {!p.rec && !ceoMode && (() => {
        const scopedTickets = floorView === 'all' ? sim.tickets : sim.tickets.filter((tk) => findApp(tk.appKey).floor === floorView);
        const openCount = scopedTickets.filter((tk) => tk.stage !== 'done').length;
        const todoKanbanCount = scopedTickets.filter((tk) => ticketKanbanColumn(tk, executingTicketId) === 'todo').length;
        const hasWork = openCount > 0 || scopedAnomalies.some((a) => a.count > 0);
        const curTicket = sim.activeTicketId ? (scopedTickets.find((tk) => tk.id === sim.activeTicketId) ?? null) : null;
        const curModelObj = aiModels.find((m) => m.id === aiSettings?.model);
        const shortModel = curModelObj ? curModelObj.name : aiSettings?.model || 'Default AI';
        const isClaude = (aiSettings?.model || '').toLowerCase().includes('claude');
        const activeQuotaRow =
          aiSettings?.quota?.find((q) =>
            isClaude ? q.group.toLowerCase().includes('claude') : q.group.toLowerCase().includes('gemini'),
          ) ?? aiSettings?.quota?.[0];
        const liveExtraTok = execution?.status === 'running' ? (execution.liveUsage?.total_tokens ?? 0) : 0;
        const usedTok = (aiSettings?.daily?.totalTokens ?? 0) + liveExtraTok;
        const pillQuota = activeQuotaRow
          ? `${activeQuotaRow.remainingPct}%`
          : `${Math.max(0, (aiSettings?.tokenBudget ?? 1_000_000) - usedTok).toLocaleString('id-ID')} sisa`;

        const unreadCount = amoraAlerts.filter((al) => !readAlertKeys.has(getAmoraAlertKey(al))).length;

        return (
          <div className="ko-right-dock">
            <div className="ko-right-pills">
              <AmoraBellControl
                recentAlerts={amoraAlerts}
                readKeys={readAlertKeys}
                unreadCount={unreadCount}
                soundEnabled={soundEnabled}
                desktopEnabled={desktopNotifEnabled}
                setupSummary={setupSummary}
                onOpenKoneksiSetting={openKoneksiSetting}
                menuOpenReq={notifMenuReq}
                onToggleSound={(next) => {
                  setSoundEnabledState(next);
                  setSoundEnabled(next);
                }}
                onToggleDesktop={(next) => {
                  setDesktopNotifEnabledState(next);
                  setDesktopNotifEnabled(next);
                }}
                onMarkOneRead={markOneAlertRead}
                onMarkAllRead={markAllAlertsRead}
                onClearAlerts={() => void clearAllAlerts()}
                onSelectTask={selectTaskFromAlert}
                onOpenKanban={() => {
                  setKanbanOpen(true);
                  setSimOpen(false);
                  setAiOpen(false);
                }}
              />
              <button
                type="button"
                className={`ko-sim-toggle${kanbanOpen ? ' is-open' : ''}`}
                aria-expanded={kanbanOpen}
                onClick={() => {
                  const next = !kanbanOpen;
                  setKanbanOpen(next);
                  if (next) {
                    setSimOpen(false);
                    setAiOpen(false);
                  }
                }}
              >
                <span className="ko-pill-lbl">
                  <AppIcon name="kanban" size={15} />
                  <span>Kanban</span>
                </span>
                <span className="ko-pill-meta">
                  {unreadCount > 0
                    ? `+${unreadCount} baru`
                    : simBoard
                      ? `${todoKanbanCount} To Do`
                      : 'Board'}
                </span>
              </button>

              <button
                type="button"
                className={`ko-sim-toggle${simOpen ? ' is-open' : ''}`}
                aria-expanded={simOpen}
                onClick={() => {
                  const next = !simOpen;
                  setSimOpen(next);
                  if (next) {
                    setAiOpen(false);
                    setKanbanOpen(false);
                  }
                }}
              >
                <span className={`ko-sim-led${hasWork ? ' on' : ''}`} />
                <span className="ko-pill-lbl">Maintenance PDAM</span>
                <span className="ko-pill-meta">
                  {curTicket && curTicket.stage !== 'done' ? `${curTicket.id} · ${STAGE_INFO[curTicket.stage].title}` : floorScopeShort}
                </span>
              </button>

              <button
                type="button"
                className={`ko-sim-toggle ko-ai-toggle${aiOpen ? ' is-open' : ''}${setupSummary && !setupSummary.allReady ? ' has-setup-warn' : ''}`}
                aria-expanded={aiOpen}
                title={
                  setupSummary && !setupSummary.allReady
                    ? `Setup awal wajib belum lengkap (${
                        setupSummary.incompleteFloors.length === 1
                          ? `${setupSummary.incompleteFloors[0]!.label} ${setupSummary.incompleteFloors[0]!.doneCount}/${setupSummary.incompleteFloors[0]!.totalCount}`
                          : `${setupSummary.doneCount}/${setupSummary.totalCount}`
                      }) — klik untuk melengkapi`
                    : 'Buka Setting Kantor AI'
                }
                onClick={() => {
                  const next = !aiOpen;
                  if (next && setupSummary && !setupSummary.allReady) {
                    setSettingTabReq({ tab: 'koneksi', seq: Date.now() });
                    if (setupSummary.incompleteFloors.length === 1) {
                      setFloorView(setupSummary.incompleteFloors[0]!.floor);
                    }
                  }
                  setAiOpen(next);
                  if (next) {
                    setSimOpen(false);
                    setKanbanOpen(false);
                  }
                }}
              >
                <span className="ko-pill-lbl">
                  <AppIcon name="settings" size={15} />
                  <span>Setting</span>
                </span>
                <span className={`ko-pill-meta${setupSummary && !setupSummary.allReady ? ' is-warn' : ''}`}>
                  {setupSummary && !setupSummary.allReady
                    ? setupSummary.incompleteFloors.length === 1
                      ? `Setup ${setupSummary.incompleteFloors[0]!.shortLabel}`
                      : `Setup ${setupSummary.doneCount}/${setupSummary.totalCount}`
                    : aiLockedNow
                      ? 'Belum Login'
                      : `${shortModel} · ${pillQuota} · ${usedTok.toLocaleString('id-ID')} token`}
                </span>
              </button>
            </div>

            <SimPanel
              open={simOpen}
              hideToggle
              onToggleOpen={() => setSimOpen((o) => !o)}
              state={sim}
              onSyncState={(nextState) => setSim(nextState)}
              workerOnline={workerOnline}
              aiLocked={aiLockedNow}
              floorAccess={floorAccess}
              onUnlockFloor={unlockFloorHandler}
              onLockFloor={lockFloorHandler}
              execution={execution}
              onOpenCreateTask={() => {
                setSimOpen(false);
                setAiOpen(false);
                setKanbanOpen(true);
                setCreateModalReq((n) => (n ?? 0) + 1);
              }}
              onOpenKanban={() => {
                setSimOpen(false);
                setAiOpen(false);
                setKanbanOpen(true);
              }}
              onDeleteTicket={deleteTicket}
              pendingExecTicketId={pendingExecTicketId}
              onExecuteTicket={executeTicket}
              onStopExecution={stopExecution}
              onClarifyTicket={clarifyAndExecuteTicket}
              onConfirmDb={(ticketId?: string) => {
                if (workerOnline) {
                  callWorker('/api/tickets/db-adjusted', ticketId ? { ticketId } : {})
                    .then((d) => d?.state && setSim(d.state))
                    .catch(() => undefined);
                } else {
                  setSim((s) => confirmDbAdjusted(s, undefined, hm(now), ticketId));
                }
              }}
              onTriggerAnomali={handleAuditAnomali}
              onResolveRustrakIssue={handleResolveRustrakIssue}
              activeFloor={floorView}
              onReset={async () => {
                const ok = await confirm({
                  title: 'Reset Seluruh Task Maintenance PDAM?',
                  message:
                    'Seluruh task di Mission Board, antrian, log aktivitas, data anomali, dan folder worktree sementara akan dihapus dan nomor urut kembali ke AMR-101.',
                  detail: 'Branch & commit Git hasil pengerjaan di repositori target tetap aman.',
                  confirmLabel: 'Ya, Reset Semua',
                });
                if (!ok) return;
                if (workerOnline) {
                  callWorker('/api/tickets/execute/stop', {})
                    .then(() => callWorker('/api/reset', {}))
                    .then((d) => {
                      if (d?.state) setSim(d.state);
                      setExecution(d?.execution ?? null);
                      setAmoraAlerts([]);
                      setAmoraToasts([]);
                      setReadAlertKeys(new Set());
                      saveReadAlertKeys(new Set());
                      window.dispatchEvent(new CustomEvent('kantor-ai-chat-clear'));
                    })
                    .catch(() => undefined);
                } else {
                  setSim(createInitialSimState());
                  setAmoraAlerts([]);
                  setAmoraToasts([]);
                  setReadAlertKeys(new Set());
                  saveReadAlertKeys(new Set());
                  window.dispatchEvent(new CustomEvent('kantor-ai-chat-clear'));
                }
              }}
            />
          </div>
        );
      })()}

      {!p.lapse && !p.rec && (() => {
        const refreshAiQuota = () => {
          if (aiBusy) return;
          setAiBusy(true);
          fetch('/api/ai/settings?refresh=1&models=1')
            .then((r) => r.json())
            .then((a) => {
              if (a?.ai) setAiSettings(a.ai);
              if (Array.isArray(a?.models)) setAiModels(a.models);
              setAiNotice('Daftar model & kuota live berhasil diperbarui.');
            })
            .catch(() => setAiNotice('Gagal memuat kuota AI dari backend.'))
            .finally(() => setAiBusy(false));
        };

        const saveAiSettings = (patch: {
          model?: string;
          fastModel?: string;
          executionSpeed?: 'auto' | 'fast' | 'full';
          tokenBudget?: number;
          resetUsage?: boolean;
          resetDate?: string;
        }) => {
          if (aiBusy) return;
          setAiBusy(true);
          callWorker('/api/ai/settings', patch)
            .then((d) => {
              if (d?.ai) setAiSettings(d.ai);
              setAiNotice(
                patch.resetUsage
                  ? 'Hitungan pengeluaran token di-reset.'
                  : patch.model !== undefined
                    ? `Model diubah ke ${patch.model || 'Default CLI'}.`
                    : patch.executionSpeed !== undefined
                      ? `Mode kecepatan diubah ke ${patch.executionSpeed}.`
                      : patch.fastModel !== undefined
                        ? `Model task ringan diubah ke ${patch.fastModel}.`
                        : 'Limit token harian diperbarui.',
              );
            })
            .catch(() => setAiNotice('Gagal menyimpan pengaturan AI.'))
            .finally(() => setAiBusy(false));
        };

        const loginAccount = (opts: { mode: 'browser' | 'no-browser'; switchAccount?: boolean }) => {
          if (aiBusy) return;
          setAiBusy(true);
          if (opts.switchAccount) {
            setAiModels([]);
            setAiSettings((prev) =>
              prev
                ? {
                    ...prev,
                    account: { signedIn: false, email: null, provider: null },
                    quota: [],
                    quotaUpdatedAt: null,
                    loginSession: {
                      active: true,
                      status: 'waiting',
                      mode: opts.mode,
                      authUrl: null,
                      message: 'Logout akun lama & menyiapkan sesi login baru...',
                      updatedAt: new Date().toISOString(),
                    },
                  }
                : prev,
            );
          }
          callWorker('/api/ai/account/login', opts)
            .then((d) => {
              if (d?.ai) setAiSettings(d.ai);
              if (Array.isArray(d?.models)) setAiModels(d.models);
              setAiNotice(
                d?.ai?.loginSession?.message ||
                  (opts.mode === 'no-browser'
                    ? 'Buka tautan login Google lalu tempel kodenya.'
                    : 'Selesaikan login akun di browser yang terbuka.'),
              );
            })
            .catch(() => setAiNotice('Gagal memulai proses login Antigravity.'))
            .finally(() => setAiBusy(false));
        };

        const submitLoginCode = (code: string) => {
          if (aiBusy) return;
          setAiBusy(true);
          callWorker('/api/ai/account/code', { code })
            .then((d) => {
              if (d?.ai) setAiSettings(d.ai);
              if (Array.isArray(d?.models)) setAiModels(d.models);
              setAiNotice(d?.ai?.loginSession?.message || 'Kode otorisasi dikirim ke CLI.');
            })
            .catch(() => setAiNotice('Gagal mengirim kode otorisasi.'))
            .finally(() => setAiBusy(false));
        };

        const cancelLogin = () => {
          if (aiBusy) return;
          setAiBusy(true);
          callWorker('/api/ai/account/login/cancel', {})
            .then((d) => {
              if (d?.ai) setAiSettings(d.ai);
              if (Array.isArray(d?.models)) setAiModels(d.models);
              setAiNotice('Proses login dibatalkan.');
            })
            .catch(() => undefined)
            .finally(() => setAiBusy(false));
        };

        const logoutAccount = () => {
          if (aiBusy) return;
          setAiBusy(true);
          setAiModels([]);
          setAiSettings((prev) =>
            prev ? { ...prev, account: { signedIn: false, email: null, provider: null }, quota: [], quotaUpdatedAt: null } : prev,
          );
          callWorker('/api/ai/account/logout', {})
            .then((d) => {
              if (d?.ai) setAiSettings(d.ai);
              if (Array.isArray(d?.models)) setAiModels(d.models);
              setAiNotice('Akun Antigravity berhasil logout.');
            })
            .catch(() => setAiNotice('Gagal logout akun Antigravity.'))
            .finally(() => setAiBusy(false));
        };

        const savePoolAccount = (payload: {
          label: string;
          kind: 'antigravity_oauth' | 'claude_cli' | 'openai_compat' | 'anthropic_api' | 'custom_cli';
          email?: string;
          customBin?: string;
          baseUrl?: string;
          presetKey?: string;
          apiKey?: string;
          preferredModel?: string;
          cachedModels?: string[];
          priority?: number;
        }) => {
          if (aiBusy) return;
          setAiBusy(true);
          callWorker('/api/ai/accounts', payload)
            .then((d) => {
              if (d?.ai) setAiSettings(d.ai);
              setAiNotice(`Profil AI "${payload.label}" disimpan terenkripsi ke SQLite.`);
            })
            .catch((err) => setAiNotice(err instanceof Error ? err.message : 'Gagal menyimpan profil AI.'))
            .finally(() => setAiBusy(false));
        };

        const testPoolAccount = async (payload: {
          id?: string;
          kind?: 'antigravity_oauth' | 'claude_cli' | 'openai_compat' | 'anthropic_api' | 'custom_cli';
          baseUrl?: string;
          customBin?: string;
          apiKey?: string;
        }) => {
          try {
            const d = await callWorker('/api/ai/accounts/test', payload);
            if (d?.ai) setAiSettings(d.ai);
            if (d?.ok) setAiNotice(`✅ ${d.message || 'Koneksi provider AI berhasil.'}`);
            return { ok: Boolean(d?.ok), models: d?.models || [], message: d?.message, error: d?.error };
          } catch (err) {
            const msg = err instanceof Error ? err.message : 'Tes koneksi provider gagal.';
            setAiNotice(`⚠ ${msg}`);
            return { ok: false, error: msg };
          }
        };

        const saveFloorAiOverride = async (floor: 1 | 2, payload: { accountId: string; model: string }) => {
          try {
            const d = await callWorker('/api/ai/floor-override', { floor, ...payload });
            if (d?.ai) setAiSettings(d.ai);
            const msg = `Engine AI Lantai ${floor} diperbarui (${d?.ai?.floorReadiness?.[String(floor)]?.label || 'Default Global'}).`;
            setAiNotice(msg);
            return { ok: Boolean(d?.ok), message: msg };
          } catch (err) {
            const msg = err instanceof Error ? err.message : `Gagal mengubah engine AI Lantai ${floor}.`;
            setAiNotice(msg);
            return { ok: false, message: msg };
          }
        };

        const activatePoolAccount = (id: string, mode?: 'browser' | 'no-browser') => {
          if (aiBusy) return;
          setAiBusy(true);
          callWorker('/api/ai/accounts/activate', { id, mode })
            .then((d) => {
              if (d?.ai) setAiSettings(d.ai);
              if (Array.isArray(d?.models)) setAiModels(d.models);
              setAiNotice(
                d?.requiresOAuthLogin
                  ? `Menyiapkan login OAuth untuk ${d.targetEmail || id}...`
                  : `Profil aktif dipindah ke ${id}.`,
              );
            })
            .catch(() => setAiNotice('Gagal mengaktifkan profil akun.'))
            .finally(() => setAiBusy(false));
        };

        const deletePoolAccount = (id: string) => {
          if (aiBusy) return;
          setAiBusy(true);
          fetch(`/api/ai/accounts?id=${encodeURIComponent(id)}`, { method: 'DELETE' })
            .then((r) => r.json())
            .then((d) => {
              if (d?.ai) setAiSettings(d.ai);
              setAiNotice(`Profil "${id}" dihapus dari pool.`);
            })
            .catch(() => setAiNotice('Gagal menghapus profil akun.'))
            .finally(() => setAiBusy(false));
        };

        const updateAutoSwapPolicy = (patch: Partial<AiAutoSwapConfig>) => {
          if (aiBusy) return;
          setAiBusy(true);
          callWorker('/api/ai/accounts/auto-swap', patch)
            .then((d) => {
              if (d?.ai) setAiSettings(d.ai);
              setAiNotice('Aturan Auto-Swap diperbarui.');
            })
            .catch(() => setAiNotice('Gagal memperbarui aturan Auto-Swap.'))
            .finally(() => setAiBusy(false));
        };

        return (
        <AiSettingCard
          open={aiOpen}
          onClose={() => setAiOpen(false)}
          requestedTab={settingTabReq}
          ai={aiSettings}
          onSyncAiSettings={(nextAi) => setAiSettings(nextAi)}
          onNotify={(msg) => setAiNotice(msg)}
          models={aiModels}
          liveTicketId={execution?.status === 'running' ? execution.runningTicketId : null}
          liveTicketTitle={
            execution?.status === 'running'
              ? (sim.tickets.find((t) => t.id === execution.runningTicketId)?.title ?? null)
              : null
          }
          liveUsage={execution?.status === 'running' ? execution.liveUsage : null}
          busy={aiBusy}
          notice={aiNotice}
          onClearNotice={() => setAiNotice(null)}
          workerOnline={workerOnline}
          activeFloor={floorView}
          onFloorChange={(fl) => setFloorView(fl)}
          floorAccess={floorAccess}
          onUnlockFloor={unlockFloorHandler}
          onLockFloor={lockFloorHandler}
          integrations={integrations}
          knowledgeDocs={knowledgeDocs}
          connectionTest={connectionTest}
          connectionTestBusy={connectionTestBusy}
          onTestConnections={handleTestConnections}
          onSyncRustrak={handleSyncRustrak}
          onSaveRustrakConfig={async (floor: 1 | 2, payload: { baseUrl?: string; publicUrl?: string; rrwebPublicUrl?: string; projectIds?: string; apiToken?: string; autoSync?: boolean }) => {
            if (!workerOnline) {
              setSyncNotice('Worker backend belum aktif.');
              return { ok: false, message: 'Worker backend belum aktif.' };
            }
            try {
              const res = await callWorker('/api/rustrak/config', { floor, ...payload });
              if (res?.rustrak) setIntegrations((prev) => (prev ? { ...prev, rustrak: res.rustrak } : prev));
              const flConn = res?.connection?.floors?.[String(floor)];
              const msg = flConn?.message ? `Rustrak Lt.${floor} disimpan (${flConn.message}).` : `Pengaturan Rustrak Lt.${floor} berhasil disimpan.`;
              setSyncNotice(msg);
              return { ok: Boolean(res?.ok), message: msg };
            } catch (err) {
              const msg = err instanceof Error ? err.message : 'Gagal menyimpan pengaturan Rustrak.';
              setSyncNotice(msg);
              return { ok: false, message: msg };
            }
          }}
          onSaveAmoraToken={async (floor: 1 | 2, token: string) => {
            if (!workerOnline) {
              setSyncNotice('Worker backend belum aktif.');
              return { ok: false };
            }
            try {
              const res = await callWorker('/api/amora/token', { floor, token });
              if (res?.state) setSim(res.state);
              if (res?.amora) {
                setIntegrations((prev) => (prev ? { ...prev, amora: res.amora } : prev));
              }
              if (res?.connection) {
                setConnectionTest((prev) => (prev ? { ...prev, amora: res.connection } : prev));
              }
              const flMsg = res?.connection?.floors?.[String(floor)]?.message;
              setSyncNotice(
                token
                  ? res?.connection?.floors?.[String(floor)]?.ok
                    ? `Token JWT Amora Lantai ${floor} disimpan & aktif (${flMsg}).`
                    : `Token JWT Lantai ${floor} tersimpan: ${flMsg || res?.connection?.message || 'Periksa koneksi.'}`
                  : `Token JWT Amora Lantai ${floor} dihapus & task sinkronisasi Lantai ${floor} dibersihkan.`,
              );
              return { ok: Boolean(res?.ok) };
            } catch (err) {
              const msg = err instanceof Error ? err.message : 'Gagal menyimpan token JWT Amora.';
              setSyncNotice(msg);
              return { ok: false, message: msg };
            }
          }}
          onSaveGitCredentials={async (floor: 1 | 2, payload: { username: string; token: string; clear?: boolean }) => {
            if (!workerOnline) {
              setSyncNotice('Worker backend belum aktif.');
              return { ok: false };
            }
            try {
              const res = await callWorker('/api/git/credentials', { floor, ...payload });
              if (res?.git) {
                setIntegrations((prev) => (prev ? { ...prev, git: res.git } : prev));
              }
              const msg = res?.cleared
                ? `Kredensial Git Lantai ${floor} dihapus dari Setting UI.`
                : `Kredensial Git Lantai ${floor} disimpan (${res?.git?.floors?.[String(floor)]?.username || payload.username}).`;
              setSyncNotice(msg);
              return { ok: Boolean(res?.ok), message: msg };
            } catch (err) {
              const msg = err instanceof Error ? err.message : 'Gagal menyimpan kredensial Git.';
              setSyncNotice(msg);
              return { ok: false, message: msg };
            }
          }}
          onSaveEmailConfig={async (payload) => {
            if (!workerOnline) {
              setSyncNotice('Worker backend belum aktif.');
              return { ok: false, message: 'Worker backend belum aktif.' };
            }
            try {
              const res = await callWorker('/api/email/config', payload);
              if (res?.email) {
                setIntegrations((prev) => (prev ? { ...prev, email: res.email } : prev));
              }
              const verifyErr = res?.verify && !res.verify.skipped && !res.verify.ok ? res.verify.error : null;
              const verifiedOk = Boolean(res?.verify && !res.verify.skipped && res.verify.ok);
              const msg = verifyErr
                ? `Data tersimpan, namun koneksi SMTP gagal: ${verifyErr}`
                : verifiedOk
                  ? 'Data tersimpan & koneksi SMTP berhasil diverifikasi!'
                  : 'Pengaturan email berhasil disimpan (terenkripsi AES-256-GCM).';
              setSyncNotice(msg);
              return { ok: Boolean(res?.ok), verified: verifiedOk, verifyError: verifyErr || undefined, message: msg };
            } catch (err) {
              const msg = err instanceof Error ? err.message : 'Gagal menyimpan konfigurasi email.';
              setSyncNotice(msg);
              return { ok: false, message: msg };
            }
          }}
          onSendAnomalyEmailNow={async () => {
            if (!workerOnline) {
              setSyncNotice('Worker backend belum aktif.');
              return { ok: false, message: 'Worker backend belum aktif.' };
            }
            try {
              const res = await callWorker('/api/email/send-anomaly', { runAudit: true });
              if (res?.state) setSim(res.state);
              if (res?.email) {
                setIntegrations((prev) => (prev ? { ...prev, email: res.email } : prev));
              }
              const sentTargets = Array.isArray(res?.deliveries)
                ? res.deliveries.filter((d: { ok?: boolean }) => d.ok).map((d: { scope?: string }) => d.scope).join(', ')
                : '';
              const msg = res?.ok
                ? `Laporan anomali berhasil dikirim ke email (${sentTargets || 'penerima'}).`
                : res?.error || 'Sebagian atau seluruh pengiriman email laporan anomali gagal.';
              setSyncNotice(msg);
              return { ok: Boolean(res?.ok), message: msg };
            } catch (err) {
              fetch('/api/email/status')
                .then((r) => (r.ok ? r.json() : null))
                .then((d) => d?.email && setIntegrations((prev) => (prev ? { ...prev, email: d.email } : prev)))
                .catch(() => undefined);
              const msg = err instanceof Error ? err.message : 'Gagal mengirim email laporan anomali.';
              setSyncNotice(msg);
              return { ok: false, message: msg };
            }
          }}
          onTelegramUpdated={(nextTg) => {
            setIntegrations((prev) => (prev ? { ...prev, telegram: nextTg } : prev));
          }}
          skills={skills}
          skillsBusy={skillsBusy}
          skillsNotice={skillsNotice}
          syncNotice={syncNotice}
          onClearSkillsNotice={() => setSkillsNotice(null)}
          onClearSyncNotice={() => setSyncNotice(null)}
          onRefreshSkills={() => {
            if (skillsBusy) return;
            setSkillsBusy(true);
            fetch('/api/skills')
              .then((r) => r.json())
              .then((d) => {
                if (Array.isArray(d?.skills)) setSkills(d.skills);
                setSkillsNotice('Daftar skill dimuat ulang.');
              })
              .catch(() => setSkillsNotice('Gagal memuat daftar skill.'))
              .finally(() => setSkillsBusy(false));
          }}
          onSaveSkill={async (payload: SkillFormPayload, isEdit: boolean) => {
            if (skillsBusy) return false;
            setSkillsBusy(true);
            try {
              const res = await fetch('/api/skills', {
                method: isEdit ? 'PUT' : 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
              });
              const d = await res.json();
              if (!res.ok || !d?.ok) {
                setSkillsNotice(d?.error || 'Gagal menyimpan skill.');
                return false;
              }
              if (Array.isArray(d.skills)) setSkills(d.skills);
              setSkillsNotice(isEdit ? `Skill "${d.skill?.name}" diperbarui.` : `Skill "${d.skill?.name}" ditambahkan.`);
              return true;
            } catch {
              setSkillsNotice('Gagal terhubung ke backend worker saat menyimpan skill.');
              return false;
            } finally {
              setSkillsBusy(false);
            }
          }}
          onToggleSkill={(id: string, enabled: boolean) => {
            if (skillsBusy) return;
            setSkillsBusy(true);
            fetch('/api/skills/toggle', {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id, enabled }),
            })
              .then((r) => r.json())
              .then((d) => {
                if (Array.isArray(d?.skills)) setSkills(d.skills);
                setSkillsNotice(enabled ? `Skill "${id}" diaktifkan.` : `Skill "${id}" dinonaktifkan.`);
              })
              .catch(() => setSkillsNotice('Gagal mengubah status skill.'))
              .finally(() => setSkillsBusy(false));
          }}
          onDeleteSkill={(id: string) => {
            if (skillsBusy) return;
            setSkillsBusy(true);
            fetch(`/api/skills?id=${encodeURIComponent(id)}`, { method: 'DELETE' })
              .then((r) => r.json())
              .then((d) => {
                if (Array.isArray(d?.skills)) setSkills(d.skills);
                setSkillsNotice(`Skill "${id}" dihapus.`);
              })
              .catch(() => setSkillsNotice('Gagal menghapus skill.'))
              .finally(() => setSkillsBusy(false));
          }}
          onRefreshQuota={refreshAiQuota}
          onLoginAccount={loginAccount}
          onSubmitLoginCode={submitLoginCode}
          onCancelLogin={cancelLogin}
          onLogoutAccount={logoutAccount}
          onSaveAccount={savePoolAccount}
          onTestAccount={testPoolAccount}
          onSaveFloorOverride={saveFloorAiOverride}
          onActivateAccount={activatePoolAccount}
          onDeleteAccount={deletePoolAccount}
          onUpdateAutoSwap={updateAutoSwapPolicy}
          onSaveSettings={saveAiSettings}
        />
        );
      })()}

      {!p.lapse && !p.rec && (
        <KanbanModal
          open={kanbanOpen}
          onClose={() => setKanbanOpen(false)}
          tickets={sim.tickets}
          activeTicketId={sim.activeTicketId}
          activeFloor={floorView}
          onFloorChange={(fl) => setFloorView(fl)}
          execution={execution}
          workerOnline={workerOnline}
          aiLocked={aiLockedNow}
          floorAccess={floorAccess}
          onUnlockFloor={unlockFloorHandler}
          onLockFloor={lockFloorHandler}
          pendingExecTicketId={pendingExecTicketId}
          createModalReq={createModalReq}
          diffModalReq={diffModalReq}
          commentModalReq={commentModalReq}
          onSelectTicket={handleSelectTicket}
          onOpenTicketFlow={(ticketId) => {
            if (sim.activeTicketId !== ticketId) handleSelectTicket(ticketId);
            setKanbanOpen(false);
            setAiOpen(false);
            setSimOpen(true);
          }}
          onSyncState={(nextState) => setSim(nextState)}
          onCreateTicket={createTaskHandler}
          onUploadAttachments={uploadAttachmentsHandler}
          onMoveStage={moveTicketToStage}
          onExecuteTicket={(ticketId) => executeTicket(ticketId)}
          onStopExecution={stopExecution}
          onFollowUpTicket={clarifyAndExecuteTicket}
          onDeleteTicket={deleteTicket}
          onConfirmDb={(ticketId) => {
            if (workerOnline) {
              callWorker('/api/tickets/db-adjusted', { ticketId })
                .then((d) => {
                  if (d?.state) setSim(d.state);
                  setSyncNotice(`Query SQL ${ticketId} ditandai sudah dieksekusi manual di DB.`);
                })
                .catch(() => undefined);
            } else {
              setSim((s) => confirmDbAdjusted(s, undefined, hm(now), ticketId));
            }
          }}
          amoraWriteBack={Boolean(
            floorView === 1 || floorView === 2
              ? integrations?.amora.floors?.[String(floorView)]?.writeBackEnabled
              : integrations?.amora.writeBackEnabled,
          )}
          amoraFloors={integrations?.amora.floors}
          onPostAmoraComment={async (ticketId, comment, files) => {
            try {
              const res = await callWorker('/api/amora/comment', { ticketId, comment, ...(files?.length ? { files } : {}) });
              if (res?.state) setSim(res.state);
              if (res?.ok) {
                setSyncNotice(`💬 Komentar Write-Back terkirim ke Amora (${ticketId}).`);
                return { ok: true };
              }
              return { ok: false, error: res?.error || 'Gagal mengirim komentar ke Amora.' };
            } catch (err) {
              return { ok: false, error: (err as Error)?.message || 'Gagal mengirim komentar ke Amora.' };
            }
          }}
        />
      )}

      <AutoNotice message={aiNotice} durationMs={3800} onDone={() => setAiNotice(null)} />
      <AutoNotice message={skillsNotice} durationMs={3800} onDone={() => setSkillsNotice(null)} />
      <AutoNotice message={syncNotice} durationMs={3800} onDone={() => setSyncNotice(null)} />

      {!p.lapse && !p.rec && setupModalOpen && setupSummary && !setupSummary.allReady && (() => {
        const singleFl = setupSummary.incompleteFloors.length === 1 ? setupSummary.incompleteFloors[0]! : null;
        return (
        <div
          className="ko-create-overlay ko-setup-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Pengaturan Awal Wajib Kantor AI"
          onClick={dismissSetupModal}
        >
          <div className="ko-create-modal ko-setup-modal" onClick={(e) => e.stopPropagation()}>
            <header className="ko-create-head">
              <div className="ko-cmt-head-title">
                <h3>
                  <IconLabel icon="settings" size={17} gap={8}>Pengaturan Awal Wajib</IconLabel>
                </h3>
                <small>
                  {singleFl
                    ? `Lengkapi koneksi & notifikasi untuk ${singleFl.label} sebelum mulai bekerja`
                    : 'Lengkapi koneksi & notifikasi per lantai berikut sebelum mulai memakai Kantor AI'}
                </small>
              </div>
              <div className="ko-cmt-head-right">
                <span className="ko-sim-badge warn">
                  {singleFl
                    ? `${singleFl.shortLabel} · ${singleFl.doneCount}/${singleFl.totalCount} Siap`
                    : `${setupSummary.incompleteFloors.length} Lantai Belum Siap`}
                </span>
                <button type="button" className="ko-kanban-close-btn" onClick={dismissSetupModal} aria-label="Tutup panduan awal">
                  <span className="ko-btn-ico" aria-hidden="true">
                    <AppIcon name="close" size={14} />
                  </span>
                  <span>Tutup</span>
                </button>
              </div>
            </header>

            <div className="ko-setup-body">
              <p className="ko-setup-intro">
                Pastikan <b>Koneksi Worker, Amora, Git &amp; MCP</b> serta <b>Notifikasi Email (Anomali &amp; Task Selesai)</b> sudah terisi di menu <b>Setting → Koneksi</b> untuk lantai yang masih kosong berikut:
              </p>

              <div className="ko-setup-floors">
                {setupSummary.incompleteFloors.map((fl) => (
                  <div key={fl.floor} className="ko-setup-floor-group">
                    <div className="ko-setup-floor-head">
                      <div className="ko-setup-floor-title">
                        <IconLabel icon={fl.floor === 1 ? 'building' : 'bar-chart'} size={14}>
                          {fl.label}
                        </IconLabel>
                        <span className="ko-sim-badge warn">
                          {fl.doneCount}/{fl.totalCount} Siap
                        </span>
                      </div>
                      {setupSummary.incompleteFloors.length > 1 && (
                        <button
                          type="button"
                          className="ko-setup-floor-go"
                          onClick={() => openKoneksiSetting(fl.floor)}
                        >
                          <IconLabel icon="plug" size={12} gap={5}>{`Isi ${fl.shortLabel}`}</IconLabel>
                        </button>
                      )}
                    </div>

                    <ul className="ko-setup-list">
                      {fl.items.map((item, idx) => (
                        <li key={`${fl.floor}-${item.id}`} className={`ko-setup-item ${item.ok ? 'is-ok' : 'is-warn'}`}>
                          <span className="ko-setup-ico" aria-hidden="true">
                            <AppIcon name={item.ok ? 'check-circle' : 'alert'} size={17} />
                          </span>
                          <div className="ko-setup-copy">
                            <div className="ko-setup-row-top">
                              <b>
                                {idx + 1}. {item.title}
                              </b>
                              <span className={`ko-sim-badge ${item.ok ? 'ok' : 'warn'}`}>
                                {item.ok ? 'Siap' : 'Wajib Diisi'}
                              </span>
                            </div>
                            <small>{item.description}</small>
                            <span className="ko-setup-status-txt">{item.statusText}</span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>

            <footer className="ko-setup-foot">
              <button type="button" className="ko-amora-cancel" onClick={dismissSetupModal}>
                Nanti Saja
              </button>
              <button
                type="button"
                className="ko-sim-primary"
                onClick={() => openKoneksiSetting(singleFl?.floor ?? setupSummary.incompleteFloors[0]?.floor)}
              >
                <IconLabel icon="plug" size={14}>
                  {singleFl ? `Isi ${singleFl.shortLabel} di Setting → Koneksi` : 'Isi di Menu Setting → Koneksi'}
                </IconLabel>
              </button>
            </footer>
          </div>
        </div>
        );
      })()}

      {!p.lapse && !p.rec && (
        <AmoraTaskToastStack
          toasts={amoraToasts}
          desktopEnabled={desktopNotifEnabled}
          soundEnabled={soundEnabled}
          onEnableDesktop={(perm) => {
            if (perm === 'granted') {
              setDesktopNotifEnabledState(true);
              setDesktopNotifEnabled(true);
            }
          }}
          onDismissToast={(alertId) => setAmoraToasts((prev) => prev.filter((x) => x.alertId !== alertId))}
          onSelectTask={selectTaskFromAlert}
          onOpenKanban={() => {
            setAmoraToasts([]);
            setKanbanOpen(true);
            setSimOpen(false);
            setAiOpen(false);
          }}
        />
      )}

      {!p.rec && (
        <div className="ko-bottom-right">
          {TAMPIL_PEMILIH_GAYA && (
            <nav className="ko-gaya" aria-label="Gaya 3D">
              {pilihBuka && (
                <ul>
                  {DAFTAR_GAYA.map((x) => (
                    <li key={x.id}>
                      <button type="button" aria-pressed={x.id === gaya} title={x.ket} onClick={() => gantiGaya(x.id as GayaId)}>
                        {x.nama}
                        {x.jenis === 'paduan' && <small>dunia</small>}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <button type="button" className="ko-gaya-btn" aria-expanded={pilihBuka} onClick={() => setPilihBuka((b) => !b)}>
                <AppIcon name="palette" size={15} />
                <span>Gaya: {g.nama}</span>
              </button>
            </nav>
          )}
          <AiChatWidget
            activeFloor={floorView}
            authenticated
            localContext={(() => {
              const ft = floorView === 'all' ? sim.tickets : sim.tickets.filter((tk) => findApp(tk.appKey).floor === floorView);
              return {
                todoCount: ft.filter((tk) => ticketKanbanColumn(tk, executingTicketId) === 'todo').length,
                inProgressCount: ft.filter((tk) => ticketKanbanColumn(tk, executingTicketId) === 'in_progress').length,
                reviewQaCount: ft.filter((tk) => ticketKanbanColumn(tk, executingTicketId) === 'review_qa').length,
                doneCount: ft.filter((tk) => ticketKanbanColumn(tk, executingTicketId) === 'done').length,
                anomalyTotal: summarizeLatestAnomalies(sim.anomalies, floorView).totalCount,
                floorLabel: floorScopeShort,
                setupReady: setupSummary ? setupSummary.allReady : true,
                floorLocked: floorKeyLockedForView,
                aiSignedIn: !aiLockedNow,
              };
            })()}
            onExecuteActions={handleChatActions}
          />
          {authSession.authRequired && authSession.authenticated && (
            <button
              type="button"
              className="ko-gaya-btn ko-auth-lock"
              onClick={handleAuthLogout}
              title={`Keluar & kunci dashboard (${authSession.username || 'operator'})`}
            >
              <AppIcon name="lock" size={15} />
              <span>Kunci</span>
            </button>
          )}
        </div>
      )}

      {!p.lapse && !p.rec && ceoMode && (() => {
        const nearDesk = ceoTelemetry.nearActorKey
          ? desks.find((d) => d.desk.key === ceoTelemetry.nearActorKey) ?? null
          : null;
        const talkDesk = ceoTalkKey ? desks.find((d) => d.desk.key === ceoTalkKey) ?? null : null;
        const bindPadHold = (patch: Partial<{ forward: number; strafe: number; turn: number }>) => ({
          onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
            e.preventDefault();
            Object.assign(ceoPadRef.current, patch);
          },
          onPointerUp: () => {
            if (patch.forward !== undefined) ceoPadRef.current.forward = 0;
            if (patch.strafe !== undefined) ceoPadRef.current.strafe = 0;
            if (patch.turn !== undefined) ceoPadRef.current.turn = 0;
          },
          onPointerLeave: () => {
            if (patch.forward !== undefined) ceoPadRef.current.forward = 0;
            if (patch.strafe !== undefined) ceoPadRef.current.strafe = 0;
            if (patch.turn !== undefined) ceoPadRef.current.turn = 0;
          },
          onPointerCancel: () => {
            ceoPadRef.current.forward = 0;
            ceoPadRef.current.strafe = 0;
            ceoPadRef.current.turn = 0;
          },
        });
        return (
          <>
            <div className="ko-ceo-hud-bar" role="region" aria-label="Kontrol Mode CEO 3D">
              <span className="ko-ceo-loc">
                <IconLabel icon="map-pin" size={13}>
                  {`Lt. ${ceoTelemetry.floor} · ${ceoTelemetry.room} · ${wibClock.hm} WIB`}
                </IconLabel>
              </span>
              <div className="ko-ceo-seg" role="group" aria-label="Sudut pandang kamera CEO">
                <button
                  type="button"
                  aria-pressed={ceoView === 'first'}
                  onClick={() => setCeoView('first')}
                  title="Tampilan kamera orang pertama (V)"
                >
                  <IconLabel icon="eye" size={13} gap={5}>First-Person</IconLabel>
                </button>
                <button
                  type="button"
                  aria-pressed={ceoView === 'third'}
                  onClick={() => setCeoView('third')}
                  title="Tampilan karakter CEO dari belakang (V)"
                >
                  <IconLabel icon="user" size={13} gap={5}>Third-Person</IconLabel>
                </button>
              </div>
              <div className="ko-ceo-seg" role="group" aria-label="Pindah cepat lantai">
                <button type="button" aria-pressed={ceoTelemetry.floor === 1 && !ceoTelemetry.onStairs} onClick={() => jumpCeoToFloor(1)}>
                  Lt. 1
                </button>
                <button type="button" aria-pressed={ceoTelemetry.floor === 2 && !ceoTelemetry.onStairs} onClick={() => jumpCeoToFloor(2)}>
                  Lt. 2
                </button>
              </div>
              <button type="button" className="ko-ceo-exit-btn" onClick={exitCeoMode} title="Kembali ke tampilan ikhtisar (Esc)">
                <AppIcon name="close" size={13} />
                <span>Keluar [Esc]</span>
              </button>
            </div>

            {ceoView === 'first' && !talkDesk && !kanbanOpen && !aiOpen && !simOpen && (
              <div className="ko-ceo-reticle" aria-hidden="true" />
            )}

            {!talkDesk && !open && (nearDesk || ceoTelemetry.nearBoard || ceoTelemetry.nearSeat || ceoTelemetry.seatedSeat) && (
              <div className="ko-ceo-prompts">
                {(nearDesk || ceoTelemetry.nearBoard) && (
                  <button
                    type="button"
                    className="ko-ceo-prompt"
                    onClick={() => {
                      if (nearDesk) openCeoActorTalk(nearDesk.desk.key);
                      else setKanbanOpen(true);
                    }}
                  >
                    <span className="ko-ceo-prompt-key">E</span>
                    <span>
                      {nearDesk ? (
                        <>
                          Berinteraksi dengan <b>{nearDesk.agen.nama}</b> · {nearDesk.doing.label}
                        </>
                      ) : (
                        <>
                          Buka <b>Kanban Board</b>
                        </>
                      )}
                    </span>
                  </button>
                )}
                {(ceoTelemetry.seatedSeat || ceoTelemetry.nearSeat) && (
                  <button
                    type="button"
                    className={`ko-ceo-prompt${ceoTelemetry.seatedSeat ? ' is-seated' : ' is-sit'}`}
                    onClick={() =>
                      setCeoSitReq({ action: ceoTelemetry.seatedSeat ? 'stand' : 'sit', seq: Date.now() })
                    }
                  >
                    <span className="ko-ceo-prompt-key">F</span>
                    <span>
                      {ceoTelemetry.seatedSeat ? (
                        <>
                          Sedang duduk di <b>{ceoTelemetry.seatedSeat.label}</b> · Klik / [F] / WASD untuk berdiri
                        </>
                      ) : (
                        <>
                          Duduk di <b>{ceoTelemetry.nearSeat?.label}</b>
                        </>
                      )}
                    </span>
                  </button>
                )}
              </div>
            )}

            {!talkDesk && !open && (
              <div className="ko-ceo-pad-wrap" aria-label="Kontrol Game CEO">
                <div className="ko-ceo-pad-grid">
                  <button type="button" className="ko-ceo-pad-btn" title="Putar kamera ke kiri (Q)" {...bindPadHold({ turn: 1 })}>
                    ↺
                  </button>
                  <button type="button" className="ko-ceo-pad-btn" title="Jalan maju (W / Panah Atas)" {...bindPadHold({ forward: 1 })}>
                    ▲
                  </button>
                  <button type="button" className="ko-ceo-pad-btn" title="Putar kamera ke kanan" {...bindPadHold({ turn: -1 })}>
                    ↻
                  </button>
                  <button type="button" className="ko-ceo-pad-btn" title="Geser kiri (A / Panah Kiri)" {...bindPadHold({ strafe: -1 })}>
                    ◀
                  </button>
                  <button type="button" className="ko-ceo-pad-btn" title="Jalan mundur (S / Panah Bawah)" {...bindPadHold({ forward: -1 })}>
                    ▼
                  </button>
                  <button type="button" className="ko-ceo-pad-btn" title="Geser kanan (D / Panah Kanan)" {...bindPadHold({ strafe: 1 })}>
                    ▶
                  </button>
                </div>
                <div className="ko-ceo-pad-side">
                  <button
                    type="button"
                    className={`ko-ceo-pad-chip${ceoSprintOn ? ' is-on' : ''}`}
                    aria-pressed={ceoSprintOn}
                    onClick={() => setCeoSprintOn((v) => !v)}
                    title="Mode lari lebih cepat (Shift)"
                  >
                    <IconLabel icon="zap" size={12} gap={4}>Lari</IconLabel>
                  </button>
                  {nearDesk && (
                    <button
                      type="button"
                      className="ko-ceo-pad-chip is-act"
                      onClick={() => openCeoActorTalk(nearDesk.desk.key)}
                    >
                      <IconLabel icon="message" size={12} gap={4}>{nearDesk.agen.nama}</IconLabel>
                    </button>
                  )}
                  {(ceoTelemetry.seatedSeat || ceoTelemetry.nearSeat) && (
                    <button
                      type="button"
                      className={`ko-ceo-pad-chip${ceoTelemetry.seatedSeat ? ' is-on' : ' is-act'}`}
                      onClick={() =>
                        setCeoSitReq({ action: ceoTelemetry.seatedSeat ? 'stand' : 'sit', seq: Date.now() })
                      }
                    >
                      <IconLabel icon="user" size={12} gap={4}>
                        {ceoTelemetry.seatedSeat ? 'Berdiri [F]' : 'Duduk [F]'}
                      </IconLabel>
                    </button>
                  )}
                </div>
                <small className="ko-ceo-hint">
                  WASD/Panah: Jalan · Tangga timur: Lt. 1 ↔ Lt. 2 · F: Duduk di meja · V: First-Person · E: Interaksi
                </small>
              </div>
            )}

            {talkDesk && (
              <HarvestMoonDialog
                desk={talkDesk}
                actorIndex={Math.max(0, desks.findIndex((d) => d.desk.key === talkDesk.desk.key))}
                messages={ceoTalkMessages}
                busy={ceoTalkBusy}
                draft={ceoTalkDraft}
                onDraftChange={setCeoTalkDraft}
                onSend={(txt) => void sendCeoActorMessage(txt)}
                onOpenDetail={() => {
                  setCeoTalkKey(null);
                  setOpen(talkDesk);
                }}
                onClose={() => setCeoTalkKey(null)}
              />
            )}
          </>
        );
      })()}

      {open && (() => {
        const liveOpen = desks.find((d) => d.desk.key === open.desk.key) ?? open;
        const roleKey = liveOpen.desk.key;
        const baseRole = roleKey.replace(/_ak$/, '');
        const actorAppKey = liveOpen.desk.appKey;
        const isWorkingNow = ['kerja', 'laporan', 'belajar', 'meeting'].includes(liveOpen.doing.activity);
        const currentIdleSpot = liveOpen.doing.activity === 'siaga' ? idleAt(roleKey, t).spot : null;
        const statusSummary =
          liveOpen.doing.activity === 'siaga' && currentIdleSpot
            ? IDLE_LABEL[currentIdleSpot]
            : liveOpen.doing.label;

        const roleTickets = !p.lapse && !p.rec
          ? sim.tickets.filter((tk) => {
              if (tk.appKey !== actorAppKey) return false;
              if (tk.stage !== 'done' && STAGE_INFO[tk.stage].owner === baseRole) return true;
              if (baseRole === 'pm') return true;
              if (baseRole === 'developer') return ['dev_work', 'qa_test', 'qa_rework', 'tech_doc', 'pm_approve', 'done'].includes(tk.stage) || !!tk.devBranch;
              if (baseRole === 'tester') return ['qa_test', 'qa_rework', 'tech_doc', 'pm_approve', 'done'].includes(tk.stage) || tk.reworkCount > 0 || tk.qaNotes.length > 0;
              if (baseRole === 'techwriter') return ['tech_doc', 'pm_approve', 'done'].includes(tk.stage) || !!tk.reportSummary;
              return false;
            })
          : [];

        const currentRoleTicket =
          roleTickets.find((tk) => tk.stage !== 'done' && STAGE_INFO[tk.stage].owner === baseRole) ?? null;

        const ticketLogsForRole = (ticketId: string) =>
          sim.logs.filter((l) => l.message.includes(ticketId) && (l.from === roleKey || l.to === roleKey || l.from === baseRole || l.to === baseRole));

        const roleTicketStatus = (tk: (typeof sim.tickets)[number]): { text: string; tone: 'ok' | 'warn' | 'run' | 'wait' } => {
          if (tk.stage !== 'done' && STAGE_INFO[tk.stage].owner === baseRole) {
            if (tk.stage === 'pm_clarify' || tk.stage === 'qa_rework') {
              return { text: 'Perlu Perbaikan', tone: 'warn' };
            }
            return { text: 'Sedang Dikerjakan', tone: 'run' };
          }
          if (tk.stage === 'done') {
            if (baseRole === 'tester') return { text: 'Lolos Uji QA', tone: 'ok' };
            if (baseRole === 'techwriter') return { text: 'Laporan Selesai', tone: 'ok' };
            if (baseRole === 'developer') return { text: 'Selesai Coding', tone: 'ok' };
            return { text: 'Disetujui & Selesai', tone: 'ok' };
          }
          if (baseRole === 'pm') return { text: 'Dipantau PM', tone: 'wait' };
          if (baseRole === 'developer') return { text: 'Sudah Diserahkan ke QA', tone: 'ok' };
          if (baseRole === 'tester') return { text: 'Lolos Uji QA', tone: 'ok' };
          if (baseRole === 'techwriter') return { text: 'Menunggu Persetujuan PM', tone: 'ok' };
          return { text: STAGE_INFO[tk.stage].title, tone: 'wait' };
        };

        const renderRoleSummary = (tk: (typeof sim.tickets)[number]) => {
          const parsed = tk.reportSummary ? parseReportSections(tk.reportSummary, tk) : null;
          const tLogs = ticketLogsForRole(tk.id);
          const times = [...new Set(tLogs.map((l) => l.time))];
          const timeText = times.length > 0 ? `Waktu aktivitas: ${times.slice().reverse().join(' → ')} WIB` : `Masuk pukul ${tk.createdAt} WIB`;
          const appName = findApp(tk.appKey).nama;

          if (baseRole === 'pm') {
            const steps: string[] = [];
            steps.push(tk.pmClarifyCount > 0 ? `Pernah minta klarifikasi (${tk.pmClarifyCount}x), lalu dipahami.` : `Task dipahami & dipetakan ke ${appName}.`);
            if (tk.devBranch) steps.push(`Menugaskan Developer di branch ${tk.devBranch}.`);
            if (tk.stage === 'done') {
              steps.push(
                tk.mergeStatus === 'merged_prod'
                  ? 'Laporan disetujui & sudah di-merge ke production.'
                  : tk.mergeStatus === 'merged_dev'
                    ? 'Laporan disetujui & sudah di-merge ke development.'
                    : 'Laporan disetujui; branch siap di-merge manual oleh operator.',
              );
            } else if (tk.stage === 'pm_approve') {
              steps.push('Menunggu persetujuan akhir PM.');
            } else {
              steps.push(`Saat ini berada di tahap: ${STAGE_INFO[tk.stage].title}.`);
            }
            return { bullets: steps, files: [], chips: [], note: timeText };
          }

          if (baseRole === 'developer') {
            const bullets: string[] = [];
            if (parsed?.ringkasan) bullets.push(`Yang dikerjakan: ${parsed.ringkasan}`);
            else bullets.push(`Mengerjakan: ${tk.title}`);
            if (tk.reworkCount > 0) bullets.push(`Revisi dari Tester: ${tk.reworkCount} kali perbaikan.`);
            if (tk.requiresDbWrite) {
              bullets.push(tk.dbAdjustedByUser ? 'Penyesuaian database sudah dikonfirmasi operator.' : 'Menunggu penyesuaian database manual oleh operator (DB Read-Only).');
            }
            if (parsed?.dbQuery) {
              bullets.push('Query SQL migrasi/DB siap copy-paste sudah dilampirkan pada laporan & Kanban.');
            }
            const chips = [
              tk.devBranch ? `Branch: ${tk.devBranch}` : null,
              parsed?.commitHash ? `Commit: ${parsed.commitHash}` : null,
            ].filter(Boolean) as string[];
            return { bullets, files: parsed?.files ?? [], chips, note: timeText };
          }

          if (baseRole === 'tester') {
            const bullets: string[] = [];
            if (tk.qaNotes.length > 0) {
              bullets.push(`Catatan QA: ${tk.qaNotes[tk.qaNotes.length - 1]}`);
            } else if (tk.stage === 'qa_test') {
              bullets.push('Sedang memeriksa perubahan kode & kesesuaian database.');
            } else {
              bullets.push(tk.reworkCount > 0 ? `Lolos uji setelah ${tk.reworkCount}x revisi Developer.` : 'Lolos uji QA tanpa catatan revisi, diteruskan ke Technical Writer.');
            }
            return {
              bullets,
              files: [],
              chips: parsed?.qaChecks ?? [],
              note: timeText,
            };
          }

          if (baseRole === 'techwriter') {
            const bullets: string[] = [];
            if (parsed?.ringkasan) bullets.push(`Isi laporan: ${parsed.ringkasan}`);
            else bullets.push('Menyusun dokumen laporan penyelesaian & hasil QA untuk PM.');
            if (parsed?.dbNote) bullets.push(`Status DB: ${parsed.dbNote}`);
            return {
              bullets,
              files: parsed?.files ?? [],
              chips: [],
              note: timeText,
            };
          }

          return { bullets: [STAGE_INFO[tk.stage].title], files: [], chips: [], note: timeText };
        };

        const anomaliLogs = !p.lapse && !p.rec && baseRole === 'anomali'
          ? sim.logs.filter((l) => l.from === roleKey || l.to === roleKey).slice(0, 4)
          : [];
        const liveExecAction =
          execution?.status === 'running' && currentRoleTicket && execution.runningTicketId === currentRoleTicket.id
            ? execution.currentAction
            : null;

        return (
          <div className="ko-sheet" role="dialog" aria-label={liveOpen.agen.nama} onClick={() => setOpen(null)}>
            <div className="ko-sheet-in" onClick={(e) => e.stopPropagation()}>
              <div className="ko-sheet-head">
                <div>
                  <h3>
                    <span className="ko-sheet-swatch" style={{ background: liveOpen.desk.color }} />
                    {liveOpen.agen.nama}
                  </h3>
                  <small className="ko-sheet-sub">
                    Lantai {liveOpen.desk.floor} · {findApp(actorAppKey).nama} · {liveOpen.agen.tugas}
                  </small>
                </div>
                <span className={`ko-sheet-badge ${isWorkingNow ? 'work' : 'idle'}`}>
                  {isWorkingNow ? 'Sedang Bekerja' : liveOpen.doing.activity === 'pulang' ? 'Di Luar Jam Kerja' : 'Sedang Santai'}
                </span>
              </div>

              <p className="ko-sheet-status">
                Kondisi sekarang: <b>{statusSummary}</b>
              </p>

              {currentRoleTicket && (
                <div className="ko-sheet-task">
                  <small>
                    Sedang Fokus di {currentRoleTicket.id} · {currentRoleTicket.kind.toUpperCase()} · {currentRoleTicket.pdam} (
                    {findApp(currentRoleTicket.appKey).nama})
                  </small>
                  <b>{currentRoleTicket.title}</b>
                  <span>
                    {liveExecAction || STAGE_INFO[currentRoleTicket.stage].title}
                    {currentRoleTicket.devBranch ? ` · ${currentRoleTicket.devBranch}` : ''}
                  </span>
                </div>
              )}

              {!p.lapse && !p.rec && baseRole === 'anomali' && (() => {
                const roleAnomalies = sim.anomalies.filter((a) => a.appKey === actorAppKey);
                return (
                <div className="ko-sheet-section">
                  <h4>Laporan Pemeriksaan Anomali (09:00 WIB)</h4>
                  {roleAnomalies.length > 0 ? (
                    <ul className="ko-sheet-list">
                      {roleAnomalies.map((an) => (
                        <li key={an.id}>
                          <div className="ko-sheet-list-top">
                            <b>{an.id} · {an.pdam} · {findApp(an.appKey).nama}</b>
                            <span className={`ko-sheet-tag ${an.count > 0 ? 'warn' : 'ok'}`}>
                              {an.count === 0 ? 'Aman · 0 Kasus' : `${an.count} Kasus`}
                            </span>
                          </div>
                          <ul className="ko-sheet-bullets">
                            {an.details.map((d, idx) => (
                              <li key={idx}>
                                <b>{d.judul}</b>: {d.rincian}
                              </li>
                            ))}
                          </ul>
                          <small className="ko-sheet-note">Dicek {formatAnomalyDateTime(an)} · Sudah dilaporkan ke PM</small>
                        </li>
                      ))}
                    </ul>
                  ) : anomaliLogs.length > 0 ? (
                    <ul className="ko-sheet-list">
                      {anomaliLogs.map((l) => (
                        <li key={l.id}>
                          <b>Pemeriksaan Pukul {l.time} WIB</b>
                          <p>{l.message}</p>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="ko-sheet-empty">
                      Belum ada hasil audit hari ini untuk {findApp(actorAppKey).nama}. Pemeriksaan berjalan pukul 09:00 WIB atau lewat tombol Cek Anomali.
                    </p>
                  )}
                </div>
                );
              })()}

              {!p.lapse && !p.rec && baseRole !== 'anomali' && (
                <div className="ko-sheet-section">
                  <h4>Riwayat Pekerjaan {liveOpen.agen.nama} ({roleTickets.length} task)</h4>
                  {roleTickets.length > 0 ? (
                    <ul className="ko-sheet-list">
                      {roleTickets.map((tk) => {
                        const st = roleTicketStatus(tk);
                        const detail = renderRoleSummary(tk);
                        return (
                          <li key={tk.id}>
                            <div className="ko-sheet-list-top">
                              <b>{tk.id} · {tk.title}</b>
                              <span className={`ko-sheet-tag ${st.tone}`}>{st.text}</span>
                            </div>
                            {detail.chips.length > 0 && (
                              <div className="ko-sheet-chips">
                                {detail.chips.map((c, idx) => (
                                  <span key={idx}>{c}</span>
                                ))}
                              </div>
                            )}
                            <ul className="ko-sheet-bullets">
                              {detail.bullets.map((b, idx) => (
                                <li key={idx}>{b}</li>
                              ))}
                            </ul>
                            {detail.files.length > 0 && (
                              <div className="ko-sheet-files">
                                <small>File yang disentuh:</small>
                                <div>
                                  {detail.files.map((f) => (
                                    <code key={f.path} title={f.note || f.path}>{f.path}</code>
                                  ))}
                                </div>
                              </div>
                            )}
                            <small className="ko-sheet-note">{detail.note}</small>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="ko-sheet-empty">
                      {liveOpen.agen.nama} belum menangani task pada sesi ini. Jika ada task di Mission Board yang masuk ke tahap {liveOpen.agen.nama}, rinciannya otomatis tampil di sini.
                    </p>
                  )}
                </div>
              )}

              {liveOpen.urgent.length > 0 && (
                <p className="ko-sheet-urgent">
                  <IconLabel icon="alert" size={14}>{liveOpen.urgent.join(' · ')}</IconLabel>
                </p>
              )}
              {liveOpen.waiting.length > 0 && (
                <div className="ko-sheet-wait">
                  <small>Menunggu tindak lanjut:</small>
                  <ul>
                    {liveOpen.waiting.map((w, i) => (
                      <li key={i}>
                        <IconLabel icon="clock" size={13}>{w}</IconLabel>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <button type="button" className="ko-sheet-close" onClick={() => setOpen(null)}>
                Tutup
              </button>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

function Tag({
  d,
  quiet,
  spot,
  idle,
  phase,
  reaction,
  isExecutingThisActor,
  elapsedSec,
  tickSec,
  refFn,
  onOpen,
}: {
  d: DeskState;
  quiet: boolean;
  spot: boolean;
  idle: IdleSpot | null;
  phase?: ActorDeskPhase;
  reaction?: ActorLiveReaction | null;
  isExecutingThisActor: boolean;
  elapsedSec: number;
  tickSec: number;
  refFn: (el: HTMLElement | null) => void;
  onOpen: () => void;
}) {
  const label = idle ? IDLE_LABEL[idle] : d.doing.label;
  const a = d.doing.activity;
  const baseRole = d.desk.key.replace(/_ak$/, '');
  const workExpr = resolveActorThinkLabel(d, {
    baseRole,
    isExecutingThisActor,
    elapsedSec,
    phase,
    tickSec,
  });
  const liveExpr = resolveLiveReactionBadge(reaction);
  const idleSpotIcon: AppIconName | null =
    idle === 'kopi' || idle === 'pantry'
      ? 'coffee'
      : idle === 'papan'
        ? 'pin'
        : idle === 'sofa'
          ? 'gamepad'
          : idle === 'lounge'
            ? 'bar-chart'
            : idle === 'ibadah'
              ? 'building'
              : idle === 'rooftop'
                ? 'leaf'
                : idle === 'server'
                  ? 'server'
                  : idle === 'arsip'
                    ? 'folder'
                    : idle === 'rapat'
                      ? 'users'
                      : null;
  const priorityLive =
    liveExpr &&
    (liveExpr.mood === 'happy' ||
      reaction === 'stretch' ||
      reaction === 'ceo_talk' ||
      reaction === 'ceo_think' ||
      reaction === 'ceo_wave' ||
      reaction === 'ceo_bye');
  const activeExpr =
    workExpr && workExpr.mood === 'struggle'
      ? workExpr
      : priorityLive
        ? liveExpr
        : workExpr ?? liveExpr;
  const thinkIcon = activeExpr?.icon ?? (!quiet ? idleSpotIcon : null);
  const thinkText = activeExpr?.label ?? null;
  const thinkMood = activeExpr?.mood ?? 'idle';
  const showThinkPill = (!quiet || Boolean(liveExpr)) && Boolean(thinkIcon || thinkText) && !(d.bubble && spot);
  return (
    <div className="ko-tag" ref={refFn} data-act={a} style={{ ['--agent' as string]: d.desk.color }}>
      <div className="ko-tag-in">
        {!quiet && d.bubble && spot && a !== 'pulang' && <p className="ko-bubble">{d.bubble}</p>}
        {showThinkPill && (
          <span className="ko-think" data-mood={thinkMood}>
            {thinkIcon && <AppIcon name={thinkIcon} size={11} />}
            {thinkText && <span>{thinkText}</span>}
          </span>
        )}
        <div className="ko-tag-row">
          <button type="button" className="ko-name" onClick={onOpen}>
            <span className="ko-dot" />
            {d.agen.nama}
            {!quiet && <span className="ko-name-act">{label}</span>}
          </button>
          {!quiet && d.waiting.length > 0 && (
            <button type="button" className="ko-bang" onClick={onOpen} aria-label={`${d.waiting.length} butir menunggu keputusan`}>
              !
            </button>
          )}
          {!quiet && d.urgent.length > 0 && (
            <span className="ko-urgent" title={d.urgent.join(' · ')}>
              <AppIcon name="alert" size={11} />
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
