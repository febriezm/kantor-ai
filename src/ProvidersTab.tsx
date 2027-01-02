import { useEffect, useMemo, useRef, useState } from 'react';
import AutoNotice from './AutoNotice';
import { useConfirm } from './ConfirmDialog';
import { AppIcon, IconLabel } from './Icons';
import type { AiAccountKind, AiFloorOverride, AiModelOption, AiPoolAccount, AiProviderPreset, AiRoleKey, AiSettingsState } from './AiSettingCard';
import type { FloorAccessState } from './SimPanel';
import { formatJakartaDateTime } from './workflow';

interface ProviderMonitorConfig {
  enabled: boolean;
  interval: '5m' | '15m' | '30m' | '1h' | '2h' | '6h';
  endpointIds: string[];
  lastRunAt: string | null;
  lastSummary: string;
}

interface ChatTestResult {
  ok: boolean;
  model: string;
  latencyMs: number;
  reply?: string;
  totalTokens?: number;
  message?: string;
  error?: string;
  keyUsedIndex?: number;
}

interface Props {
  ai: AiSettingsState | null;
  models?: AiModelOption[];
  activeFloor?: 1 | 2 | 'all';
  workerOnline?: boolean;
  floorAccess?: FloorAccessState | null;
  onSyncAiSettings?: (nextAi: AiSettingsState) => void;
  onSaveFloorOverride?: (
    floor: 1 | 2,
    payload: { accountId: string; model: string },
  ) => Promise<{ ok: boolean; message?: string }> | { ok: boolean; message?: string };
  onNotify?: (msg: string) => void;
}

const ROLE_META: { key: AiRoleKey; label: string; desc: string }[] = [
  { key: 'pm', label: 'PM (Project Manager)', desc: 'Analisis task, klarifikasi, & susun Execution Brief' },
  { key: 'developer', label: 'Developer', desc: 'Coding, edit file, branch, & auto-commit' },
  { key: 'tester', label: 'Tester QA', desc: 'Cek diff, php -l / node --check, & validasi DB read-only' },
  { key: 'techwriter', label: 'Technical Writer', desc: 'Update MODULE.md, ringkasan akhir, & SQL migrasi' },
  { key: 'anomali', label: 'Anomali', desc: 'Audit anomali DB & triage bug Rustrak' },
];

const EMPTY_ROLES = (): Record<AiRoleKey, AiFloorOverride> => ({
  pm: { accountId: '', model: '' },
  developer: { accountId: '', model: '' },
  tester: { accountId: '', model: '' },
  techwriter: { accountId: '', model: '' },
  anomali: { accountId: '', model: '' },
});

const API_MODE_OPTIONS: { value: '' | 'chat_completions' | 'responses' | 'anthropic_messages'; label: string }[] = [
  { value: '', label: 'Auto (Deteksi dari jenis & URL)' },
  { value: 'chat_completions', label: 'chat_completions (/v1/chat/completions)' },
  { value: 'responses', label: 'responses (/v1/responses · OpenAI/Codex)' },
  { value: 'anthropic_messages', label: 'anthropic_messages (/v1/messages · Claude)' },
];

const INTERVAL_OPTIONS: ProviderMonitorConfig['interval'][] = ['5m', '15m', '30m', '1h', '2h', '6h'];

function formatHeadersText(headers?: Record<string, string>) {
  if (!headers || typeof headers !== 'object') return '';
  return Object.entries(headers)
    .map(([k, v]) => `${k}: ${v}`)
    .join('\n');
}

function parseHeadersText(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of String(raw || '').split(/\r?\n/)) {
    const idx = line.indexOf(':');
    if (idx <= 0) continue;
    const k = line.slice(0, idx).trim();
    const v = line.slice(idx + 1).trim();
    if (k && v) out[k] = v;
  }
  return out;
}

async function apiJson(url: string, opts?: RequestInit) {
  const resp = await fetch(url, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(opts?.headers || {}) },
    ...opts,
  });
  const data = await resp.json().catch(() => ({}));
  return { ok: resp.ok && data?.ok !== false, status: resp.status, data };
}

export default function ProvidersTab({
  ai,
  models = [],
  activeFloor = 2,
  workerOnline = false,
  floorAccess = null,
  onSyncAiSettings,
  onSaveFloorOverride,
  onNotify,
}: Props) {
  const confirm = useConfirm();
  const [search, setSearch] = useState('');
  const [localNotice, setLocalNotice] = useState<string | null>(null);
  const [busyAllProbe, setBusyAllProbe] = useState(false);
  const [busyMap, setBusyMap] = useState<Record<string, string>>({});

  // Paste Import
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [pasteBusy, setPasteBusy] = useState(false);

  // Import JSON file ref
  const importFileRef = useRef<HTMLInputElement | null>(null);

  // Full Editor state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [edLabel, setEdLabel] = useState('');
  const [edKind, setEdKind] = useState<AiAccountKind>('openai_compat');
  const [edBaseUrl, setEdBaseUrl] = useState('');
  const [edCustomBin, setEdCustomBin] = useState('');
  const [edPresetKey, setEdPresetKey] = useState('');
  const [edApiMode, setEdApiMode] = useState<'' | 'chat_completions' | 'responses' | 'anthropic_messages'>('');
  const [edPrefModel, setEdPrefModel] = useState('');
  const [edApiKey, setEdApiKey] = useState('');
  const [edClearSecret, setEdClearSecret] = useState(false);
  const [edHasSecret, setEdHasSecret] = useState(false);
  const [edSecretMask, setEdSecretMask] = useState('');
  const [edTimeoutSec, setEdTimeoutSec] = useState('');
  const [edHeadersText, setEdHeadersText] = useState('');
  const [edExtraBodyText, setEdExtraBodyText] = useState('');
  const [edModels, setEdModels] = useState<string[]>([]);
  const [edModelMeta, setEdModelMeta] = useState<Record<string, { contextLength?: number }>>({});
  const [edModelFilter, setEdModelFilter] = useState('');
  const [edNewModel, setEdNewModel] = useState('');
  const [edProbeBusy, setEdProbeBusy] = useState(false);
  const [edSaveBusy, setEdSaveBusy] = useState(false);
  const [edMsg, setEdMsg] = useState<string | null>(null);

  // Per-card live results: Test Chat, Test All Models, Key Pool drawer
  const [chatResults, setChatResults] = useState<Record<string, ChatTestResult>>({});
  const [batchMap, setBatchMap] = useState<
    Record<string, { running: boolean; done: number; total: number; results: ChatTestResult[] }>
  >({});
  const batchStopRef = useRef<Record<string, boolean>>({});
  const [poolOpenId, setPoolOpenId] = useState<string | null>(null);
  const [poolLabelDraft, setPoolLabelDraft] = useState('');
  const [poolKeyDraft, setPoolKeyDraft] = useState('');
  const [poolBusy, setPoolBusy] = useState(false);

  // Background Health Monitor
  const [monitor, setMonitor] = useState<ProviderMonitorConfig>({
    enabled: false,
    interval: '15m',
    endpointIds: [],
    lastRunAt: null,
    lastSummary: '',
  });
  const [monitorBusy, setMonitorBusy] = useState(false);

  // Per-Role Engine & Model Mapping (per Lantai)
  const [roleFloor, setRoleFloor] = useState<1 | 2>(activeFloor === 1 ? 1 : 2);
  const [roleDrafts, setRoleDrafts] = useState<Record<1 | 2, Record<AiRoleKey, AiFloorOverride>>>({
    1: EMPTY_ROLES(),
    2: EMPTY_ROLES(),
  });
  const [roleSaveBusy, setRoleSaveBusy] = useState(false);

  useEffect(() => {
    if (activeFloor === 1 || activeFloor === 2) setRoleFloor(activeFloor);
  }, [activeFloor]);

  useEffect(() => {
    if (!ai?.roleOverrides) return;
    setRoleDrafts({
      1: { ...EMPTY_ROLES(), ...(ai.roleOverrides['1'] || {}) },
      2: { ...EMPTY_ROLES(), ...(ai.roleOverrides['2'] || {}) },
    });
  }, [JSON.stringify(ai?.roleOverrides || {})]);

  useEffect(() => {
    setPoolLabelDraft('');
    setPoolKeyDraft('');
  }, [poolOpenId]);

  useEffect(() => {
    return () => {
      for (const k of Object.keys(batchStopRef.current)) {
        batchStopRef.current[k] = true;
      }
    };
  }, []);

  useEffect(() => {
    if (!workerOnline) return;
    apiJson('/api/ai/providers/monitor')
      .then((r) => {
        if (r.ok && r.data?.monitor) setMonitor(r.data.monitor);
      })
      .catch(() => undefined);
  }, [workerOnline]);

  const notify = (msg: string) => {
    setLocalNotice(msg);
    onNotify?.(msg);
  };

  const syncAi = (nextAi?: AiSettingsState) => {
    if (nextAi && onSyncAiSettings) onSyncAiSettings(nextAi);
  };

  const setCardBusy = (id: string, tag: string | null) => {
    setBusyMap((prev) => {
      const next = { ...prev };
      if (tag) next[id] = tag;
      else delete next[id];
      return next;
    });
  };

  const allProviders = useMemo(
    () => (ai?.accounts || []).filter((a) => a.kind !== 'antigravity_oauth'),
    [ai?.accounts],
  );

  const filteredProviders = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return allProviders;
    return allProviders.filter((p) => {
      const hay = [p.label, p.id, p.baseUrl, p.kind, p.apiMode, p.preferredModel, ...(p.cachedModels || [])]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [allProviders, search]);

  const fallbackChain = useMemo(
    () =>
      allProviders
        .filter((a) => a.inFallbackChain)
        .sort((a, b) => (a.fallbackOrder ?? 999) - (b.fallbackOrder ?? 999)),
    [allProviders],
  );

  const presets: AiProviderPreset[] = ai?.providerPresets || [];

  const openNewEditor = () => {
    setEditingId(null);
    setEdLabel('');
    setEdKind('openai_compat');
    setEdBaseUrl('');
    setEdCustomBin('');
    setEdPresetKey('');
    setEdApiMode('');
    setEdPrefModel('');
    setEdApiKey('');
    setEdClearSecret(false);
    setEdHasSecret(false);
    setEdSecretMask('');
    setEdTimeoutSec('');
    setEdHeadersText('');
    setEdExtraBodyText('');
    setEdModels([]);
    setEdModelMeta({});
    setEdModelFilter('');
    setEdNewModel('');
    setEdMsg(null);
    setEditorOpen(true);
  };

  const openEditProvider = (acc: AiPoolAccount) => {
    setEditingId(acc.id);
    setEdLabel(acc.label || '');
    setEdKind(acc.kind);
    setEdBaseUrl(acc.baseUrl || '');
    setEdCustomBin(acc.customBin || '');
    setEdPresetKey(acc.presetKey || '');
    setEdApiMode(acc.apiMode || '');
    setEdPrefModel(acc.preferredModel || '');
    setEdApiKey('');
    setEdClearSecret(false);
    setEdHasSecret(Boolean(acc.hasSecret));
    setEdSecretMask(acc.secretMask || '');
    setEdTimeoutSec(acc.timeoutSec ? String(acc.timeoutSec) : '');
    setEdHeadersText(formatHeadersText(acc.headers));
    setEdExtraBodyText(
      acc.extraBody && Object.keys(acc.extraBody).length > 0 ? JSON.stringify(acc.extraBody, null, 2) : '',
    );
    setEdModels(Array.isArray(acc.cachedModels) ? [...acc.cachedModels] : []);
    setEdModelMeta(acc.modelMeta ? { ...acc.modelMeta } : {});
    setEdModelFilter('');
    setEdNewModel('');
    setEdMsg(null);
    setEditorOpen(true);
  };

  const applyPreset = (pr: AiProviderPreset) => {
    setEdPresetKey(pr.key);
    if (!editingId) setEdLabel(pr.label);
    setEdKind(pr.kind);
    setEdBaseUrl(pr.baseUrl || '');
    setEdCustomBin(pr.customBin || '');
    setEdPrefModel(pr.defaultModel || '');
    setEdApiMode(pr.kind === 'anthropic_api' ? 'anthropic_messages' : '');
    setEdMsg(null);
  };

  const handlePasteImport = async () => {
    if (!pasteText.trim() || pasteBusy) return;
    setPasteBusy(true);
    try {
      const r = await apiJson('/api/ai/providers/parse-import', {
        method: 'POST',
        body: JSON.stringify({ text: pasteText, probe: true }),
      });
      if (!r.ok || !r.data?.endpoint) {
        notify(`⚠ ${r.data?.message || r.data?.error || 'Gagal parse teks.'}`);
        return;
      }
      const ep = r.data.endpoint;
      setEditingId(null);
      setEdLabel(ep.name || 'Custom Endpoint');
      setEdKind(ep.kind || 'openai_compat');
      setEdBaseUrl(ep.baseUrl || '');
      setEdCustomBin('');
      setEdPresetKey('');
      setEdApiMode(ep.apiMode || '');
      setEdPrefModel(ep.model || '');
      setEdApiKey(ep.apiKey || '');
      setEdClearSecret(false);
      setEdHasSecret(false);
      setEdSecretMask('');
      setEdTimeoutSec('');
      setEdHeadersText(formatHeadersText(ep.headers));
      setEdExtraBodyText('');
      setEdModels(Array.isArray(r.data.models) ? r.data.models : ep.model ? [ep.model] : []);
      setEdModelMeta({});
      setEdMsg(`✅ ${r.data.message || 'Endpoint berhasil diparse — silakan periksa lalu klik Simpan Endpoint.'}`);
      setPasteOpen(false);
      setPasteText('');
      setEditorOpen(true);
    } finally {
      setPasteBusy(false);
    }
  };

  const handleProbeInEditor = async () => {
    if (edProbeBusy) return;
    setEdProbeBusy(true);
    setEdMsg('Menghubungi endpoint & mengambil daftar model...');
    try {
      const r = await apiJson('/api/ai/providers/probe', {
        method: 'POST',
        body: JSON.stringify({
          id: editingId || undefined,
          kind: edKind,
          baseUrl: edBaseUrl.trim(),
          customBin: edCustomBin.trim(),
          apiMode: edApiMode,
          apiKey: edApiKey.trim() || undefined,
          headers: parseHeadersText(edHeadersText),
          timeoutSec: edTimeoutSec ? Number(edTimeoutSec) : undefined,
        }),
      });
      if (r.ok) {
        const fetched: string[] = Array.isArray(r.data.models) ? r.data.models : [];
        if (fetched.length > 0) {
          setEdModels((prev) => [...prev, ...fetched.filter((m) => !prev.includes(m))].slice(0, 250));
          if (!edPrefModel.trim()) setEdPrefModel(fetched[0]);
        }
        if (r.data.modelMeta && typeof r.data.modelMeta === 'object') {
          setEdModelMeta((prev) => ({ ...prev, ...r.data.modelMeta }));
        }
        if (r.data.baseUrl && !edBaseUrl.trim()) setEdBaseUrl(r.data.baseUrl);
        syncAi(r.data.ai);
        setEdMsg(`✅ ${r.data.message || 'Endpoint UP'}`);
      } else {
        setEdMsg(`⚠ ${r.data?.error || r.data?.message || 'Probe gagal'}`);
      }
    } finally {
      setEdProbeBusy(false);
    }
  };

  const handleSaveEditor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!edLabel.trim() || edSaveBusy) return;
    let parsedExtraBody: Record<string, unknown> = {};
    if (edExtraBodyText.trim()) {
      try {
        const obj = JSON.parse(edExtraBodyText);
        if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
          setEdMsg('⚠ extra_body harus berupa objek JSON, mis. {"temperature": 0.2}');
          return;
        }
        parsedExtraBody = obj;
      } catch (err) {
        setEdMsg(`⚠ JSON extra_body tidak valid: ${err instanceof Error ? err.message : 'syntax error'}`);
        return;
      }
    }

    setEdSaveBusy(true);
    try {
      const mergedModels = edPrefModel.trim() && !edModels.includes(edPrefModel.trim())
        ? [edPrefModel.trim(), ...edModels]
        : edModels;
      const r = await apiJson('/api/ai/accounts', {
        method: 'POST',
        body: JSON.stringify({
          id: editingId || undefined,
          label: edLabel.trim(),
          kind: edKind,
          baseUrl: edBaseUrl.trim(),
          customBin: edCustomBin.trim(),
          presetKey: edPresetKey || undefined,
          apiMode: edApiMode,
          preferredModel: edPrefModel.trim(),
          cachedModels: mergedModels,
          modelMeta: edModelMeta,
          headers: parseHeadersText(edHeadersText),
          extraBody: parsedExtraBody,
          timeoutSec: edTimeoutSec.trim() ? Number(edTimeoutSec) : null,
          ...(edApiKey.trim() ? { apiKey: edApiKey.trim() } : {}),
          ...(edClearSecret ? { clearSecret: true } : {}),
        }),
      });
      if (!r.ok) {
        setEdMsg(`⚠ ${r.data?.error || 'Gagal menyimpan provider.'}`);
        return;
      }
      syncAi(r.data.ai);
      setEditorOpen(false);
      notify(editingId ? `Provider "${edLabel.trim()}" diperbarui.` : `Provider "${edLabel.trim()}" ditambahkan.`);
    } finally {
      setEdSaveBusy(false);
    }
  };

  const handleProbeAll = async () => {
    if (busyAllProbe) return;
    setBusyAllProbe(true);
    try {
      const r = await apiJson('/api/ai/providers/probe', { method: 'POST', body: JSON.stringify({ all: true }) });
      if (r.ok) {
        syncAi(r.data.ai);
        if (r.data.monitor) setMonitor(r.data.monitor);
        notify(`Health Check selesai: ${r.data.upCount ?? 0}/${r.data.total ?? 0} provider UP.`);
      } else {
        notify(`⚠ ${r.data?.error || 'Health Check gagal.'}`);
      }
    } finally {
      setBusyAllProbe(false);
    }
  };

  const handleProbeOne = async (acc: AiPoolAccount) => {
    setCardBusy(acc.id, 'probe');
    try {
      const r = await apiJson('/api/ai/providers/probe', { method: 'POST', body: JSON.stringify({ id: acc.id }) });
      syncAi(r.data?.ai);
      notify(r.ok ? `${acc.label}: ${r.data?.message || 'UP'}` : `⚠ ${acc.label}: ${r.data?.error || 'DOWN'}`);
    } finally {
      setCardBusy(acc.id, null);
    }
  };

  const handleRefreshModels = async (acc: AiPoolAccount) => {
    setCardBusy(acc.id, 'refresh');
    try {
      const r = await apiJson('/api/ai/providers/refresh-models', { method: 'POST', body: JSON.stringify({ id: acc.id }) });
      syncAi(r.data?.ai);
      notify(r.ok ? `${acc.label}: ${r.data?.message || 'Model diperbarui'}` : `⚠ ${acc.label}: ${r.data?.error || 'Gagal refresh model'}`);
    } finally {
      setCardBusy(acc.id, null);
    }
  };

  const handleTestChat = async (acc: AiPoolAccount, modelOverride?: string) => {
    setCardBusy(acc.id, 'chat');
    try {
      const targetModel = modelOverride || acc.preferredModel || acc.cachedModels?.[0] || '';
      const r = await apiJson('/api/ai/providers/test-chat', {
        method: 'POST',
        body: JSON.stringify({ id: acc.id, model: targetModel, maxTokens: 48 }),
      });
      const res: ChatTestResult = {
        ok: Boolean(r.ok),
        model: r.data?.model || targetModel,
        latencyMs: Number(r.data?.latencyMs || 0),
        reply: r.data?.reply,
        totalTokens: r.data?.totalTokens,
        message: r.data?.message,
        error: r.data?.error,
        keyUsedIndex: r.data?.keyUsedIndex,
      };
      setChatResults((prev) => ({ ...prev, [acc.id]: res }));
      notify(res.ok ? `Test Chat ${acc.label} (${res.model}): ${res.message}` : `⚠ Test Chat ${acc.label}: ${res.error || 'Gagal'}`);
    } finally {
      setCardBusy(acc.id, null);
    }
  };

  const handleTestAllModels = async (acc: AiPoolAccount) => {
    const modelsToTest = acc.cachedModels?.length ? acc.cachedModels : acc.preferredModel ? [acc.preferredModel] : [];
    if (modelsToTest.length === 0) {
      notify(`⚠ ${acc.label} belum memiliki daftar model. Klik Refresh Models dulu.`);
      return;
    }
    batchStopRef.current[acc.id] = false;
    setBatchMap((prev) => ({ ...prev, [acc.id]: { running: true, done: 0, total: modelsToTest.length, results: [] } }));
    const results: ChatTestResult[] = [];
    for (let i = 0; i < modelsToTest.length; i++) {
      if (batchStopRef.current[acc.id]) break;
      const m = modelsToTest[i]!;
      const r = await apiJson('/api/ai/providers/test-chat', {
        method: 'POST',
        body: JSON.stringify({ id: acc.id, model: m, maxTokens: 24 }),
      });
      results.push({
        ok: Boolean(r.ok),
        model: m,
        latencyMs: Number(r.data?.latencyMs || 0),
        reply: r.data?.reply,
        totalTokens: r.data?.totalTokens,
        error: r.data?.error,
      });
      setBatchMap((prev) => ({
        ...prev,
        [acc.id]: { running: !batchStopRef.current[acc.id] && i + 1 < modelsToTest.length, done: i + 1, total: modelsToTest.length, results: [...results] },
      }));
    }
    setBatchMap((prev) => ({
      ...prev,
      [acc.id]: { running: false, done: results.length, total: modelsToTest.length, results: [...results] },
    }));
    const okCount = results.filter((x) => x.ok).length;
    notify(`Test All Models ${acc.label}: ${okCount}/${results.length} model merespons OK.`);
  };

  const handleDuplicate = async (acc: AiPoolAccount) => {
    setCardBusy(acc.id, 'dup');
    try {
      const r = await apiJson('/api/ai/providers/duplicate', { method: 'POST', body: JSON.stringify({ id: acc.id }) });
      if (r.ok) {
        syncAi(r.data.ai);
        notify(`Provider "${acc.label}" diduplikasi menjadi "${r.data.accountRecord?.label}".`);
      } else {
        notify(`⚠ ${r.data?.error || 'Gagal menduplikasi.'}`);
      }
    } finally {
      setCardBusy(acc.id, null);
    }
  };

  const handleDelete = async (acc: AiPoolAccount) => {
    const ok = await confirm({
      title: `Hapus Provider "${acc.label}"?`,
      message: 'Provider beserta API key terenkripsi & Key Pool miliknya akan dihapus permanen.',
      confirmLabel: 'Ya, Hapus Provider',
    });
    if (!ok) return;
    setCardBusy(acc.id, 'del');
    try {
      const r = await apiJson(`/api/ai/accounts?id=${encodeURIComponent(acc.id)}`, { method: 'DELETE' });
      if (r.ok) {
        syncAi(r.data.ai);
        notify(`Provider "${acc.label}" dihapus.`);
      } else {
        notify(`⚠ ${r.data?.error || 'Gagal menghapus provider.'}`);
      }
    } finally {
      setCardBusy(acc.id, null);
    }
  };

  const handleFallbackAction = async (payload: { action: 'add' | 'remove' | 'reorder'; id?: string; ids?: string[] }) => {
    const r = await apiJson('/api/ai/providers/fallback', { method: 'POST', body: JSON.stringify(payload) });
    if (r.ok) {
      syncAi(r.data.ai);
      notify(payload.action === 'add' ? 'Ditambahkan ke Fallback Chain.' : payload.action === 'remove' ? 'Dihapus dari Fallback Chain.' : 'Urutan Fallback Chain diperbarui.');
    } else {
      notify(`⚠ ${r.data?.error || 'Gagal memperbarui Fallback Chain.'}`);
    }
  };

  const handleAddPoolKey = async (providerId: string) => {
    if (!poolKeyDraft.trim() || poolBusy) return;
    setPoolBusy(true);
    try {
      const r = await apiJson('/api/ai/providers/pool', {
        method: 'POST',
        body: JSON.stringify({ id: providerId, action: 'add', label: poolLabelDraft.trim(), apiKey: poolKeyDraft.trim() }),
      });
      if (r.ok) {
        syncAi(r.data.ai);
        setPoolLabelDraft('');
        setPoolKeyDraft('');
        notify('Key cadangan ditambahkan & dienkripsi AES-256-GCM.');
      } else {
        notify(`⚠ ${r.data?.error || 'Gagal menambahkan key.'}`);
      }
    } finally {
      setPoolBusy(false);
    }
  };

  const handleRemovePoolKey = async (providerId: string, keyId: string) => {
    setPoolBusy(true);
    try {
      const r = await apiJson('/api/ai/providers/pool', {
        method: 'POST',
        body: JSON.stringify({ id: providerId, action: 'remove', keyId }),
      });
      if (r.ok) {
        syncAi(r.data.ai);
        notify('Key cadangan dihapus dari Key Pool.');
      }
    } finally {
      setPoolBusy(false);
    }
  };

  const handleExportJson = async () => {
    const r = await apiJson('/api/ai/providers/export');
    if (!r.ok) {
      notify('⚠ Gagal mengekspor konfigurasi provider.');
      return;
    }
    const blob = new Blob([JSON.stringify(r.data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kantor-ai-providers-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify(`Export JSON selesai (${r.data.endpoints?.length ?? 0} provider, API key dikecualikan).`);
  };

  const handleImportJsonFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const r = await apiJson('/api/ai/providers/import', {
        method: 'POST',
        body: JSON.stringify({ endpoints: Array.isArray(parsed) ? parsed : parsed?.endpoints }),
      });
      if (r.ok) {
        syncAi(r.data.ai);
        notify(r.data.message || 'Import JSON selesai.');
      } else {
        notify(`⚠ ${r.data?.error || 'Import JSON gagal.'}`);
      }
    } catch {
      notify('⚠ File JSON tidak valid.');
    }
  };

  const handleSaveMonitor = async (patch: Partial<ProviderMonitorConfig>) => {
    setMonitorBusy(true);
    try {
      const r = await apiJson('/api/ai/providers/monitor', { method: 'POST', body: JSON.stringify(patch) });
      if (r.ok && r.data?.monitor) {
        setMonitor(r.data.monitor);
        notify(r.data.monitor.enabled ? `Health Monitor aktif setiap ${r.data.monitor.interval}.` : 'Health Monitor dimatikan.');
      }
    } finally {
      setMonitorBusy(false);
    }
  };

  const handleRunMonitorNow = async () => {
    setMonitorBusy(true);
    try {
      const r = await apiJson('/api/ai/providers/monitor/test', { method: 'POST', body: '{}' });
      if (r.ok) {
        syncAi(r.data.ai);
        if (r.data.monitor) setMonitor(r.data.monitor);
        notify(`Monitor selesai: ${r.data.upCount ?? 0}/${r.data.total ?? 0} provider UP.`);
      }
    } finally {
      setMonitorBusy(false);
    }
  };

  const handleSaveRoleOverrides = async (reset = false) => {
    if (roleSaveBusy) return;
    setRoleSaveBusy(true);
    try {
      const r = await apiJson('/api/ai/floor-role-overrides', {
        method: 'POST',
        body: JSON.stringify(reset ? { floor: roleFloor, reset: true } : { floor: roleFloor, roles: roleDrafts[roleFloor] }),
      });
      if (r.ok) {
        syncAi(r.data.ai);
        notify(
          reset
            ? `Mapping role Lantai ${roleFloor} direset ke Default Lantai.`
            : r.data.multiRoleActive
              ? `Mapping role Lantai ${roleFloor} disimpan (Mode Estafet Multi-Model aktif).`
              : `Mapping role Lantai ${roleFloor} disimpan.`,
        );
      } else {
        notify(`⚠ ${r.data?.error || 'Gagal menyimpan mapping role.'}`);
      }
    } finally {
      setRoleSaveBusy(false);
    }
  };

  const moveModelInEditor = (idx: number, dir: -1 | 1) => {
    setEdModels((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item!);
      return next;
    });
  };

  const pinModelToTop = (m: string) => {
    setEdModels((prev) => [m, ...prev.filter((x) => x !== m)]);
    setEdPrefModel(m);
  };

  const visibleEditorModels = useMemo(() => {
    const q = edModelFilter.trim().toLowerCase();
    return edModels
      .map((m, idx) => ({ m, idx }))
      .filter(({ m }) => !q || m.toLowerCase().includes(q));
  }, [edModels, edModelFilter]);

  const floor1Id = ai?.floorOverrides?.['1']?.accountId || '';
  const floor2Id = ai?.floorOverrides?.['2']?.accountId || '';
  const fl1Locked = Boolean(workerOnline && floorAccess?.floors?.['1']?.required && !floorAccess?.floors?.['1']?.unlocked);
  const fl2Locked = Boolean(workerOnline && floorAccess?.floors?.['2']?.required && !floorAccess?.floors?.['2']?.unlocked);
  const allFloorsLocked = Boolean(workerOnline && floorAccess?.anyRequired && fl1Locked && fl2Locked);

  return (
    <div className="ko-sim-body ko-prov-wrap">
      {allFloorsLocked && (
        <div className="ko-sim-card" style={{ borderColor: 'rgb(250 204 21 / 0.38)', background: 'rgb(234 179 8 / 0.08)' }}>
          <small style={{ color: '#fde047', fontWeight: 600 }}>
            <IconLabel icon="lock" size={13}>
              Semua Key Lantai masih terkunci — buka minimal Key Lantai 1 atau Lantai 2 (di Maintenance PDAM / Setting → Koneksi) untuk menambah, mengubah, atau menguji provider AI.
            </IconLabel>
          </small>
        </div>
      )}
      {/* Toolbar Utama 1:1 Hermes custom-endpoints */}
      <div className="ko-sim-card ko-prov-toolbar-card">
        <div className="ko-prov-toolbar">
          <div className="ko-prov-search">
            <AppIcon name="search" size={14} />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari provider, URL, atau nama model..."
              aria-label="Cari provider"
            />
          </div>
          <div className="ko-prov-toolbar-acts">
            <button type="button" disabled={!workerOnline || busyAllProbe} onClick={handleProbeAll} title="Cek status & latensi semua provider">
              <IconLabel icon={busyAllProbe ? 'loader' : 'zap'} size={13}>
                {busyAllProbe ? 'Mengecek…' : 'Cek Semua'}
              </IconLabel>
            </button>
            <button
              type="button"
              className={pasteOpen ? 'is-on' : undefined}
              disabled={!workerOnline}
              onClick={() => setPasteOpen((o) => !o)}
              title="Tempel potongan curl / JSON / URL + Bearer key untuk auto-parse"
            >
              <IconLabel icon="copy" size={13}>Paste Import</IconLabel>
            </button>
            <button type="button" disabled={!workerOnline} onClick={handleExportJson} title="Ekspor JSON konfigurasi (tanpa API key)">
              <IconLabel icon="download" size={13}>Export</IconLabel>
            </button>
            <button type="button" disabled={!workerOnline} onClick={() => importFileRef.current?.click()} title="Impor file JSON provider">
              <IconLabel icon="upload" size={13}>Import</IconLabel>
            </button>
            <input
              ref={importFileRef}
              type="file"
              accept=".json,application/json"
              style={{ display: 'none' }}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleImportJsonFile(file);
                e.target.value = '';
              }}
            />
            <button type="button" className="ko-sim-primary" disabled={!workerOnline} onClick={openNewEditor}>
              <IconLabel icon="plus" size={13}>Endpoint Baru</IconLabel>
            </button>
          </div>
        </div>

        <AutoNotice as="small" className="ko-prov-notice" durationMs={5500} message={localNotice} onDone={() => setLocalNotice(null)} />

        {pasteOpen && (
          <div className="ko-prov-paste-box">
            <div className="ko-prov-paste-head">
              <b>Paste Import (curl / JSON / URL + Bearer Key)</b>
              <small>Tempel contoh <code>curl https://... -H &quot;Authorization: Bearer ...&quot;</code> atau objek JSON — sistem mengekstrak URL, key, header, model &amp; langsung probe.</small>
            </div>
            <textarea
              rows={4}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder={`curl https://api.deepseek.com/v1/chat/completions \\\n  -H "Authorization: Bearer sk-..." \\\n  -d '{"model":"deepseek-chat"}'`}
            />
            <div className="ko-prov-paste-acts">
              <button type="button" onClick={() => setPasteOpen(false)} disabled={pasteBusy}>Batal</button>
              <button type="button" className="ko-sim-primary" disabled={pasteBusy || !pasteText.trim()} onClick={handlePasteImport}>
                <IconLabel icon={pasteBusy ? 'loader' : 'sparkles'} size={13}>
                  {pasteBusy ? 'Memparse & Probe…' : 'Parse & Auto-Probe'}
                </IconLabel>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Full Endpoint Editor (Hermes Parity) */}
      {editorOpen && (
        <form className="ko-sim-card ko-prov-editor" onSubmit={handleSaveEditor}>
          <div className="ko-sim-card-top">
            <b>
              <IconLabel icon="edit" size={14}>
                {editingId ? `Edit Provider: ${edLabel || editingId}` : 'Tambah Endpoint Provider Baru'}
              </IconLabel>
            </b>
            <button type="button" className="ko-prov-icon-btn" onClick={() => setEditorOpen(false)} aria-label="Tutup editor">
              <AppIcon name="close" size={14} />
            </button>
          </div>

          {presets.length > 0 && (
            <div className="ko-ai-presets">
              {presets.map((pr) => (
                <button
                  key={pr.key}
                  type="button"
                  className={edPresetKey === pr.key ? 'is-on' : undefined}
                  title={pr.hint}
                  onClick={() => applyPreset(pr)}
                >
                  {pr.label.split(' (')[0]}
                </button>
              ))}
            </div>
          )}

          <div className="ko-prov-form-grid">
            <label className="ko-ai-field">
              <span>Nama Provider</span>
              <input type="text" required value={edLabel} onChange={(e) => setEdLabel(e.target.value)} placeholder="mis. CipRouter / DeepSeek / Claude API" />
            </label>
            <label className="ko-ai-field">
              <span>Jenis Engine</span>
              <select value={edKind} onChange={(e) => setEdKind(e.target.value as AiAccountKind)}>
                <option value="openai_compat">OpenAI-Compatible API (CipRouter · DeepSeek · OpenRouter · Ollama)</option>
                <option value="anthropic_api">Anthropic Claude API (HTTP Messages Tool-Calling)</option>
                <option value="claude_cli">Claude Code CLI (claude)</option>
                <option value="custom_cli">Custom CLI Wrapper</option>
              </select>
            </label>
            <label className="ko-ai-field">
              <span>{edKind === 'custom_cli' ? 'Perintah CLI' : 'Base URL'}</span>
              {edKind === 'custom_cli' ? (
                <input type="text" required value={edCustomBin} onChange={(e) => setEdCustomBin(e.target.value)} placeholder="mis. /usr/local/bin/my-cli" />
              ) : (
                <input
                  type="url"
                  required={edKind === 'openai_compat'}
                  value={edBaseUrl}
                  onChange={(e) => setEdBaseUrl(e.target.value)}
                  placeholder={edKind === 'anthropic_api' ? 'https://api.anthropic.com' : 'https://ciprouter.com/v1'}
                />
              )}
            </label>
            <label className="ko-ai-field">
              <span>API Mode</span>
              <select
                value={edApiMode}
                disabled={edKind === 'claude_cli' || edKind === 'custom_cli'}
                onChange={(e) => setEdApiMode(e.target.value as '' | 'chat_completions' | 'responses' | 'anthropic_messages')}
              >
                {API_MODE_OPTIONS.map((o) => (
                  <option key={o.value || 'auto'} value={o.value}>{o.label}</option>
                ))}
              </select>
            </label>
            <label className="ko-ai-field">
              <span>Model Utama (Default)</span>
              <input
                type="text"
                value={edPrefModel}
                onChange={(e) => setEdPrefModel(e.target.value)}
                placeholder="mis. deepseek-v4.1-flash-1017-uncen"
              />
            </label>
            <label className="ko-ai-field">
              <span>Timeout HTTP (detik, opsional)</span>
              <input
                type="number"
                min={5}
                max={600}
                value={edTimeoutSec}
                onChange={(e) => setEdTimeoutSec(e.target.value)}
                placeholder="Default 120 dtk"
              />
            </label>
            <label className="ko-ai-field ko-prov-span-2">
              <span>
                API Key (AES-256-GCM) {edHasSecret ? `· Tersimpan (${edSecretMask})` : '· Opsional untuk Ollama lokal'}
              </span>
              <div className="ko-prov-key-row">
                <input
                  type="password"
                  autoComplete="new-password"
                  value={edApiKey}
                  disabled={edClearSecret}
                  onChange={(e) => setEdApiKey(e.target.value)}
                  placeholder={edHasSecret ? 'Kosongkan untuk mempertahankan key lama, atau isi key baru...' : 'sk-... / tip_...'}
                />
                {edHasSecret && (
                  <label className="ko-prov-chk-inline">
                    <input type="checkbox" checked={edClearSecret} onChange={(e) => setEdClearSecret(e.target.checked)} />
                    <span>Hapus Key</span>
                  </label>
                )}
              </div>
            </label>
            {edKind === 'claude_cli' && (
              <label className="ko-ai-field ko-prov-span-2">
                <span>Command CLI (default: claude)</span>
                <input type="text" value={edCustomBin} onChange={(e) => setEdCustomBin(e.target.value)} placeholder="claude" />
              </label>
            )}
          </div>

          {/* Interactive Model Manager (Pin ★, ↑/↓, Context Length, Add/Remove) */}
          <div className="ko-prov-models-box">
            <div className="ko-prov-models-head">
              <b>Daftar Model ({edModels.length}) — Pin ★ untuk Default &amp; Atur Urutan</b>
              <div className="ko-prov-models-tools">
                <input
                  type="text"
                  value={edModelFilter}
                  onChange={(e) => setEdModelFilter(e.target.value)}
                  placeholder="Filter model..."
                />
                <input
                  type="text"
                  value={edNewModel}
                  onChange={(e) => setEdNewModel(e.target.value)}
                  placeholder="Tambah ID model manual..."
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      const m = edNewModel.trim();
                      if (m && !edModels.includes(m)) setEdModels((prev) => [m, ...prev]);
                      if (m && !edPrefModel.trim()) setEdPrefModel(m);
                      setEdNewModel('');
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => {
                    const m = edNewModel.trim();
                    if (!m) return;
                    if (!edModels.includes(m)) setEdModels((prev) => [m, ...prev]);
                    if (!edPrefModel.trim()) setEdPrefModel(m);
                    setEdNewModel('');
                  }}
                >
                  <IconLabel icon="plus" size={12}>Tambah</IconLabel>
                </button>
              </div>
            </div>
            {visibleEditorModels.length > 0 ? (
              <ul className="ko-prov-model-list">
                {visibleEditorModels.slice(0, 80).map(({ m, idx }) => {
                  const isDefault = m === edPrefModel.trim();
                  const ctxVal = edModelMeta[m]?.contextLength ?? '';
                  return (
                    <li key={m} className={isDefault ? 'is-pinned' : undefined}>
                      <button
                        type="button"
                        className={`ko-prov-star${isDefault ? ' is-on' : ''}`}
                        title="Jadikan model default & pin ke paling atas"
                        onClick={() => pinModelToTop(m)}
                      >
                        ★
                      </button>
                      <code className="ko-prov-model-id" title={m}>{m}</code>
                      <input
                        type="number"
                        className="ko-prov-ctx-in"
                        min={1024}
                        step={1024}
                        value={ctxVal}
                        placeholder="Ctx (ops)"
                        title="Context length (token)"
                        onChange={(e) => {
                          const num = Number(e.target.value);
                          setEdModelMeta((prev) => {
                            const next = { ...prev };
                            if (Number.isFinite(num) && num > 0) next[m] = { contextLength: Math.round(num) };
                            else delete next[m];
                            return next;
                          });
                        }}
                      />
                      <button type="button" className="ko-prov-mini-btn" disabled={idx === 0} onClick={() => moveModelInEditor(idx, -1)} title="Naik">↑</button>
                      <button type="button" className="ko-prov-mini-btn" disabled={idx === edModels.length - 1} onClick={() => moveModelInEditor(idx, 1)} title="Turun">↓</button>
                      <button
                        type="button"
                        className="ko-prov-mini-btn warn"
                        onClick={() => setEdModels((prev) => prev.filter((x) => x !== m))}
                        title="Hapus dari daftar"
                      >
                        ×
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <small className="ko-prov-muted">Belum ada daftar model. Klik <b>Probe &amp; Ambil Model</b> atau tambahkan manual di atas.</small>
            )}
          </div>

          {/* Custom Headers & extra_body JSON */}
          <div className="ko-prov-form-grid">
            <label className="ko-ai-field">
              <span>Custom Headers (1 per baris: <code>Key: Value</code>)</span>
              <textarea
                rows={3}
                value={edHeadersText}
                onChange={(e) => setEdHeadersText(e.target.value)}
                placeholder={`HTTP-Referer: https://kantor.aurora-ai-rnd.web.id\nX-Title: Kantor AI`}
              />
            </label>
            <label className="ko-ai-field">
              <span><code>extra_body</code> JSON (override parameter request)</span>
              <textarea
                rows={3}
                value={edExtraBodyText}
                onChange={(e) => setEdExtraBodyText(e.target.value)}
                placeholder={`{\n  "temperature": 0.2\n}`}
              />
            </label>
          </div>

          {edMsg && <small className="ko-prov-ed-msg">{edMsg}</small>}

          <div className="ko-prov-editor-foot">
            <button type="button" disabled={edProbeBusy || edSaveBusy || edKind === 'custom_cli'} onClick={handleProbeInEditor}>
              <IconLabel icon={edProbeBusy ? 'loader' : 'plug'} size={13}>
                {edProbeBusy ? 'Mengecek…' : 'Probe & Ambil Model'}
              </IconLabel>
            </button>
            <div className="ko-prov-editor-foot-right">
              <button type="button" onClick={() => setEditorOpen(false)} disabled={edSaveBusy}>Batal</button>
              <button type="submit" className="ko-sim-primary" disabled={edSaveBusy || !edLabel.trim()}>
                <IconLabel icon={edSaveBusy ? 'loader' : 'save'} size={13}>
                  {edSaveBusy ? 'Menyimpan…' : 'Simpan Endpoint'}
                </IconLabel>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Daftar Kartu Provider */}
      <div className="ko-prov-cards">
        {filteredProviders.length === 0 ? (
          <div className="ko-sim-card">
            <small className="ko-prov-muted">
              {allProviders.length === 0
                ? 'Belum ada provider eksternal. Klik "+ Endpoint Baru" atau "Paste Import" untuk menambahkan CipRouter, DeepSeek, OpenRouter, Claude API, atau Ollama.'
                : `Tidak ada provider yang cocok dengan pencarian "${search}".`}
            </small>
          </div>
        ) : (
          filteredProviders.map((acc) => {
            const busyTag = busyMap[acc.id];
            const h = acc.lastHealth;
            const isFl1 = floor1Id === acc.id;
            const isFl2 = floor2Id === acc.id;
            const isGlobal = ai?.activeAccountId === acc.id;
            const keyCount = (acc.hasSecret ? 1 : 0) + (acc.keyPool?.length || 0);
            const headerCount = acc.headers ? Object.keys(acc.headers).length : 0;
            const chatRes = chatResults[acc.id];
            const batch = batchMap[acc.id];
            const isPoolOpen = poolOpenId === acc.id;
            const isHttpApi = acc.kind === 'openai_compat' || acc.kind === 'anthropic_api';

            return (
              <div key={acc.id} className={`ko-sim-card ko-prov-card${isFl1 || isFl2 || isGlobal ? ' is-used' : ''}`}>
                <div className="ko-prov-card-head">
                  <div className="ko-prov-card-title">
                    <b>{acc.label}</b>
                    <div className="ko-prov-badges">
                      <span className="ko-prov-pill kind">
                        {acc.kind === 'openai_compat'
                          ? 'OpenAI-Compat'
                          : acc.kind === 'anthropic_api'
                            ? 'Anthropic API'
                            : acc.kind === 'claude_cli'
                              ? 'Claude CLI'
                              : 'Custom CLI'}
                      </span>
                      {acc.apiMode && <span className="ko-prov-pill mode">{acc.apiMode}</span>}
                      {h ? (
                        <span className={`ko-prov-pill ${h.status === 'up' ? 'up' : 'down'}`} title={h.error || (h.checkedAt ? formatJakartaDateTime(h.checkedAt) : '')}>
                          ● {h.status === 'up' ? `UP ${h.latencyMs}ms` : `DOWN${h.httpStatus ? ` ${h.httpStatus}` : ''}`}
                        </span>
                      ) : (
                        <span className="ko-prov-pill muted">Belum dicek</span>
                      )}
                      {acc.inFallbackChain && (
                        <span className="ko-prov-pill fb">Fallback #{acc.fallbackOrder}</span>
                      )}
                      {keyCount > 1 && <span className="ko-prov-pill pool">Key Pool: {keyCount}</span>}
                      {isFl2 && <span className="ko-prov-pill floor">Dipakai Lt.2</span>}
                      {isFl1 && <span className="ko-prov-pill floor">Dipakai Lt.1</span>}
                      {isGlobal && <span className="ko-prov-pill floor">Aktif Global</span>}
                    </div>
                  </div>
                </div>

                <div className="ko-prov-meta">
                  <span>
                    <AppIcon name="globe" size={12} />{' '}
                    <code>{acc.baseUrl || acc.customBin || '-'}</code>
                  </span>
                  <span>
                    <AppIcon name="bot" size={12} />{' '}
                    <b>{acc.preferredModel || '(belum pilih model)'}</b>
                    {acc.cachedModels?.length ? ` · ${acc.cachedModels.length} model` : ''}
                  </span>
                  {acc.secretMask && (
                    <span>
                      <AppIcon name="key" size={12} /> Key <code>{acc.secretMask}</code>
                    </span>
                  )}
                  {headerCount > 0 && <span>{headerCount} custom header</span>}
                  {acc.timeoutSec && <span>Timeout {acc.timeoutSec}s</span>}
                </div>

                {h?.status === 'down' && h.error && (
                  <small className="ko-prov-err">
                    <IconLabel icon="alert" size={12}>{h.error}</IconLabel>
                  </small>
                )}

                {/* Baris Aksi Utama (1:1 Hermes + Switch Lantai Kantor AI) */}
                <div className="ko-prov-acts">
                  {onSaveFloorOverride && (
                    <>
                      <button
                        type="button"
                        className={isFl2 ? 'is-on' : 'ko-sim-primary'}
                        disabled={!workerOnline || fl2Locked || Boolean(busyTag)}
                        title={fl2Locked ? 'Buka Key Lantai 2 dulu di Setting → Koneksi' : 'Gunakan provider ini untuk Lantai 2 · Akuntansi'}
                        onClick={() => onSaveFloorOverride(2, { accountId: isFl2 ? '' : acc.id, model: isFl2 ? '' : (acc.preferredModel || '') })}
                      >
                        <IconLabel icon={isFl2 ? 'check' : 'play'} size={12}>
                          {isFl2 ? 'Aktif Lt.2 (Lepas)' : 'Pakai Lt.2'}
                        </IconLabel>
                      </button>
                      <button
                        type="button"
                        className={isFl1 ? 'is-on' : undefined}
                        disabled={!workerOnline || fl1Locked || Boolean(busyTag)}
                        title={fl1Locked ? 'Buka Key Lantai 1 dulu di Setting → Koneksi' : 'Gunakan provider ini untuk Lantai 1 · Inventori'}
                        onClick={() => onSaveFloorOverride(1, { accountId: isFl1 ? '' : acc.id, model: isFl1 ? '' : (acc.preferredModel || '') })}
                      >
                        <IconLabel icon={isFl1 ? 'check' : 'play'} size={12}>
                          {isFl1 ? 'Aktif Lt.1 (Lepas)' : 'Pakai Lt.1'}
                        </IconLabel>
                      </button>
                    </>
                  )}
                  <button type="button" disabled={!workerOnline || Boolean(busyTag)} onClick={() => openEditProvider(acc)}>
                    <IconLabel icon="edit" size={12}>Edit</IconLabel>
                  </button>
                  <button type="button" disabled={!workerOnline || Boolean(busyTag)} onClick={() => handleProbeOne(acc)}>
                    <IconLabel icon={busyTag === 'probe' ? 'loader' : 'plug'} size={12}>Probe</IconLabel>
                  </button>
                  {isHttpApi && (
                    <>
                      <button type="button" disabled={!workerOnline || Boolean(busyTag)} onClick={() => handleTestChat(acc)}>
                        <IconLabel icon={busyTag === 'chat' ? 'loader' : 'zap'} size={12}>Test Chat</IconLabel>
                      </button>
                      <button
                        type="button"
                        disabled={!workerOnline || Boolean(busyTag)}
                        onClick={() => {
                          if (batch?.running) batchStopRef.current[acc.id] = true;
                          else handleTestAllModels(acc);
                        }}
                      >
                        <IconLabel icon={batch?.running ? 'square' : 'rocket'} size={12}>
                          {batch?.running ? `Stop (${batch.done}/${batch.total})` : 'Test All Models'}
                        </IconLabel>
                      </button>
                      <button type="button" disabled={!workerOnline || Boolean(busyTag)} onClick={() => handleRefreshModels(acc)}>
                        <IconLabel icon={busyTag === 'refresh' ? 'loader' : 'refresh'} size={12}>Refresh Models</IconLabel>
                      </button>
                      <button
                        type="button"
                        className={isPoolOpen ? 'is-on' : undefined}
                        disabled={!workerOnline}
                        onClick={() => setPoolOpenId(isPoolOpen ? null : acc.id)}
                      >
                        <IconLabel icon="key" size={12}>{`Key Pool (${keyCount})`}</IconLabel>
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    className={acc.inFallbackChain ? 'is-on' : undefined}
                    disabled={!workerOnline || Boolean(busyTag)}
                    onClick={() => handleFallbackAction({ action: acc.inFallbackChain ? 'remove' : 'add', id: acc.id })}
                  >
                    <IconLabel icon="repeat" size={12}>
                      {acc.inFallbackChain ? '- Fallback' : '+ Fallback'}
                    </IconLabel>
                  </button>
                  <button type="button" disabled={!workerOnline || Boolean(busyTag)} onClick={() => handleDuplicate(acc)} title="Duplikasi provider & kunci terenkripsi">
                    <IconLabel icon="copy" size={12}>Clone</IconLabel>
                  </button>
                  <button type="button" className="warn" disabled={!workerOnline || Boolean(busyTag)} onClick={() => handleDelete(acc)} title="Hapus provider">
                    <AppIcon name="trash" size={12} />
                  </button>
                </div>

                {/* Inline Hasil Test Chat */}
                {chatRes && (
                  <div className={`ko-prov-chat-res ${chatRes.ok ? 'ok' : 'err'}`}>
                    <b>{chatRes.ok ? `✓ ${chatRes.model} · ${chatRes.latencyMs}ms${chatRes.totalTokens ? ` · ${chatRes.totalTokens} tok` : ''}` : `✕ ${chatRes.model} · Gagal (${chatRes.latencyMs}ms)`}</b>
                    <span>{chatRes.ok ? `"${chatRes.reply}"` : chatRes.error}</span>
                  </div>
                )}

                {/* Inline Progress & Hasil Test All Models */}
                {batch && (batch.running || batch.results.length > 0) && (
                  <div className="ko-prov-batch">
                    <div className="ko-prov-batch-head">
                      <b>
                        Test All Models: {batch.results.filter((x) => x.ok).length} OK / {batch.done} selesai (dari {batch.total})
                      </b>
                      {!batch.running && (
                        <button
                          type="button"
                          className="ko-prov-mini-btn"
                          onClick={() =>
                            setBatchMap((prev) => {
                              const next = { ...prev };
                              delete next[acc.id];
                              return next;
                            })
                          }
                        >
                          Tutup
                        </button>
                      )}
                    </div>
                    <div className="ko-prov-batch-list">
                      {batch.results.map((r) => (
                        <div key={r.model} className={`ko-prov-batch-row ${r.ok ? 'ok' : 'err'}`}>
                          <span>{r.ok ? '✓' : '✕'}</span>
                          <code>{r.model}</code>
                          <small>{r.ok ? `${r.latencyMs}ms` : (r.error || 'Gagal').slice(0, 60)}</small>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Inline Key Pool Drawer (Multi-Key Rotation AES-256-GCM) */}
                {isPoolOpen && (
                  <div className="ko-prov-pool-drawer">
                    <div className="ko-prov-pool-head">
                      <b>Key Pool — Rotasi Otomatis saat 401 / 429</b>
                      <small>Semua API Key dienkripsi AES-256-GCM. Jika key utama terkena rate limit, agent otomatis berputar ke key cadangan berikutnya.</small>
                    </div>
                    <ul className="ko-prov-pool-list">
                      <li>
                        <span><b>Key Utama</b> · <code>{acc.hasSecret ? acc.secretMask : '(kosong)'}</code></span>
                        <span className="ko-prov-pill up">Primary</span>
                      </li>
                      {(acc.keyPool || []).map((kp) => (
                        <li key={kp.id}>
                          <span><b>{kp.label}</b> · <code>{kp.mask}</code></span>
                          <button
                            type="button"
                            className="ko-prov-mini-btn warn"
                            disabled={poolBusy}
                            onClick={() => handleRemovePoolKey(acc.id, kp.id)}
                            title="Hapus key cadangan"
                          >
                            Hapus
                          </button>
                        </li>
                      ))}
                    </ul>
                    <div className="ko-prov-pool-add">
                      <input
                        type="text"
                        value={poolLabelDraft}
                        onChange={(e) => setPoolLabelDraft(e.target.value)}
                        placeholder="Label key (mis. Cadangan 2)"
                      />
                      <input
                        type="password"
                        autoComplete="new-password"
                        value={poolKeyDraft}
                        onChange={(e) => setPoolKeyDraft(e.target.value)}
                        placeholder="Tempel API Key cadangan..."
                      />
                      <button
                        type="button"
                        className="ko-sim-primary"
                        disabled={poolBusy || !poolKeyDraft.trim()}
                        onClick={() => handleAddPoolKey(acc.id)}
                      >
                        <IconLabel icon={poolBusy ? 'loader' : 'plus'} size={12}>Tambah Key</IconLabel>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Mapping Engine & Model per Role (Estafet Multi-Model per Lantai) */}
      {(() => {
        const flKey = String(roleFloor) as '1' | '2';
        const roleFlLocked = roleFloor === 1 ? fl1Locked : fl2Locked;
        const allAccounts = ai?.accounts || [];
        const baseFloorAccId = ai?.floorOverrides?.[flKey]?.accountId || '';
        const baseFloorAcc = allAccounts.find((a) => a.id === baseFloorAccId);
        const baseFloorLabel = baseFloorAcc ? baseFloorAcc.label : 'Global / Antigravity';
        const isMultiActive = Boolean(ai?.floorReadiness?.[flKey]?.multiRoleActive);
        const curDraft = roleDrafts[roleFloor];
        const agyModelIds = models.length > 0
          ? models.map((m) => m.id)
          : ['gemini-4-neon-medium', 'gemini-4-neon-high', 'gemini-4-neon-low', 'gemini-4-carbon-medium', 'gemini-4-hydrogen-medium', 'claude-sonnet-5-5-medium', 'claude-opus-5-5-medium'];

        return (
          <div className="ko-sim-card ko-prov-roles-card">
            <div className="ko-sim-card-top">
              <b>
                <IconLabel icon="users" size={14}>Engine &amp; Model per Role (Estafet Multi-Model)</IconLabel>
              </b>
              <div className="ko-prov-roles-head-right">
                <span className={`ko-sim-badge ${isMultiActive ? 'ok' : ''}`}>
                  {isMultiActive ? 'Mode Estafet Aktif' : 'Mode Tunggal · Default Lantai'}
                </span>
                <div className="ko-prov-floor-pills" role="group" aria-label="Pilih lantai mapping role">
                  <button type="button" className={roleFloor === 1 ? 'is-on' : undefined} onClick={() => setRoleFloor(1)}>
                    Lt. 1 · Inventori
                  </button>
                  <button type="button" className={roleFloor === 2 ? 'is-on' : undefined} onClick={() => setRoleFloor(2)}>
                    Lt. 2 · Akuntansi
                  </button>
                </div>
              </div>
            </div>
            <small className="ko-prov-muted">
              Atur provider &amp; model spesifik untuk tiap peran di <b>Lantai {roleFloor}</b> (mis. PM pakai Antigravity Gemini Neon, Developer pakai CipRouter DeepSeek). Bila semua role dibiarkan <i>Default Lantai ({baseFloorLabel})</i>, eksekusi tetap berjalan 1 sesi cepat tanpa estafet.
            </small>

            <div className="ko-prov-roles-list">
              {ROLE_META.map((rm) => {
                const entry = curDraft[rm.key] || { accountId: '', model: '' };
                const chosenAcc = entry.accountId ? allAccounts.find((a) => a.id === entry.accountId) : baseFloorAcc;
                const modelOptions =
                  chosenAcc && chosenAcc.kind !== 'antigravity_oauth'
                    ? (chosenAcc.cachedModels?.length ? chosenAcc.cachedModels : chosenAcc.preferredModel ? [chosenAcc.preferredModel] : [])
                    : agyModelIds;
                const listId = `ko-role-models-${roleFloor}-${rm.key}`;
                return (
                  <div key={rm.key} className="ko-prov-role-row">
                    <div className="ko-prov-role-info">
                      <b>{rm.label}</b>
                      <small>{rm.desc}</small>
                    </div>
                    <select
                      value={entry.accountId}
                      disabled={!workerOnline || roleFlLocked || roleSaveBusy}
                      aria-label={`Provider untuk ${rm.label}`}
                      onChange={(e) => {
                        const nextAccId = e.target.value;
                        const hit = allAccounts.find((a) => a.id === nextAccId);
                        const autoModel = hit ? (hit.preferredModel || (hit.kind === 'antigravity_oauth' ? 'gemini-4-neon-medium' : hit.cachedModels?.[0] || '')) : '';
                        setRoleDrafts((prev) => ({
                          ...prev,
                          [roleFloor]: {
                            ...prev[roleFloor],
                            [rm.key]: { accountId: nextAccId, model: autoModel },
                          },
                        }));
                      }}
                    >
                      <option value="">Default Lantai ({baseFloorLabel})</option>
                      {allAccounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {`${a.label} (${a.kind === 'antigravity_oauth' ? 'Antigravity' : a.kind === 'openai_compat' ? 'OpenAI-Compat' : a.kind === 'claude_cli' ? 'Claude CLI' : a.kind === 'anthropic_api' ? 'Anthropic API' : 'CLI'})`}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      list={listId}
                      value={entry.model}
                      disabled={!workerOnline || roleFlLocked || roleSaveBusy}
                      aria-label={`Model untuk ${rm.label}`}
                      placeholder={roleFlLocked ? `Buka Key Lt.${roleFloor} dulu` : 'Model (kosong = default provider)'}
                      onChange={(e) => {
                        const val = e.target.value;
                        setRoleDrafts((prev) => ({
                          ...prev,
                          [roleFloor]: {
                            ...prev[roleFloor],
                            [rm.key]: { ...prev[roleFloor][rm.key], model: val },
                          },
                        }));
                      }}
                    />
                    <datalist id={listId}>
                      {modelOptions.slice(0, 80).map((m) => (
                        <option key={m} value={m} />
                      ))}
                    </datalist>
                  </div>
                );
              })}
            </div>

            <div className="ko-prov-roles-foot">
              <button
                type="button"
                disabled={!workerOnline || roleFlLocked || roleSaveBusy}
                onClick={() => handleSaveRoleOverrides(true)}
              >
                <IconLabel icon="rotate-ccw" size={12}>Reset ke Default Lt.{roleFloor}</IconLabel>
              </button>
              <button
                type="button"
                className="ko-sim-primary"
                disabled={!workerOnline || roleFlLocked || roleSaveBusy}
                onClick={() => handleSaveRoleOverrides(false)}
              >
                <IconLabel icon={roleSaveBusy ? 'loader' : 'save'} size={13}>
                  {roleSaveBusy ? 'Menyimpan…' : `Simpan Mapping Role Lt.${roleFloor}`}
                </IconLabel>
              </button>
            </div>
          </div>
        );
      })()}

      {/* Bagian Bawah: Fallback Chain & Health Monitor Berkala */}
      <div className="ko-prov-bottom-grid">
        <div className="ko-sim-card">
          <div className="ko-sim-card-top">
            <b>
              <IconLabel icon="repeat" size={14}>Urutan Fallback Chain</IconLabel>
            </b>
            <span className={`ko-sim-badge ${fallbackChain.length > 0 ? 'ok' : ''}`}>
              {fallbackChain.length} Provider
            </span>
          </div>
          <small className="ko-prov-muted">
            Saat provider aktif terkena 429/5xx (setelah semua Key Pool habis), Auto-Swap berpindah sesuai urutan #1 → #2 → dst.
          </small>
          {fallbackChain.length === 0 ? (
            <small className="ko-prov-muted">Belum ada provider di Fallback Chain. Klik tombol <b>+ Fallback</b> pada kartu provider di atas.</small>
          ) : (
            <ol className="ko-prov-fb-list">
              {fallbackChain.map((item, idx) => (
                <li key={item.id}>
                  <span className="ko-prov-fb-num">#{idx + 1}</span>
                  <div className="ko-prov-fb-copy">
                    <b>{item.label}</b>
                    <small>{item.preferredModel || item.baseUrl || item.kind}</small>
                  </div>
                  <div className="ko-prov-fb-btns">
                    <button
                      type="button"
                      className="ko-prov-mini-btn"
                      disabled={idx === 0}
                      onClick={() => {
                        const ids = fallbackChain.map((x) => x.id);
                        [ids[idx - 1], ids[idx]] = [ids[idx]!, ids[idx - 1]!];
                        handleFallbackAction({ action: 'reorder', ids });
                      }}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="ko-prov-mini-btn"
                      disabled={idx === fallbackChain.length - 1}
                      onClick={() => {
                        const ids = fallbackChain.map((x) => x.id);
                        [ids[idx], ids[idx + 1]] = [ids[idx + 1]!, ids[idx]!];
                        handleFallbackAction({ action: 'reorder', ids });
                      }}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      className="ko-prov-mini-btn warn"
                      onClick={() => handleFallbackAction({ action: 'remove', id: item.id })}
                    >
                      ×
                    </button>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>

        <div className="ko-sim-card">
          <div className="ko-sim-card-top">
            <b>
              <IconLabel icon="shield-check" size={14}>Health Monitor Berkala</IconLabel>
            </b>
            <span className={`ko-sim-badge ${monitor.enabled ? 'ok' : ''}`}>
              {monitor.enabled ? `Aktif · ${monitor.interval}` : 'Nonaktif'}
            </span>
          </div>
          <label className="ko-ai-swap-chk">
            <input
              type="checkbox"
              checked={monitor.enabled}
              disabled={!workerOnline || monitorBusy}
              onChange={(e) => handleSaveMonitor({ enabled: e.target.checked })}
            />
            <span>Pantau status &amp; latensi provider secara berkala di latar belakang</span>
          </label>
          <div className="ko-prov-mon-row">
            <label className="ko-ai-field">
              <span>Interval Pengecekan</span>
              <select
                value={monitor.interval}
                disabled={!workerOnline || monitorBusy}
                onChange={(e) => handleSaveMonitor({ interval: e.target.value as ProviderMonitorConfig['interval'] })}
              >
                {INTERVAL_OPTIONS.map((iv) => (
                  <option key={iv} value={iv}>Setiap {iv}</option>
                ))}
              </select>
            </label>
            <button type="button" className="ko-sim-primary" disabled={!workerOnline || monitorBusy} onClick={handleRunMonitorNow}>
              <IconLabel icon={monitorBusy ? 'loader' : 'zap'} size={13}>
                {monitorBusy ? 'Mengecek…' : 'Cek Monitor Sekarang'}
              </IconLabel>
            </button>
          </div>
          {monitor.lastSummary && (
            <small className="ko-prov-muted">
              Terakhir: <b>{monitor.lastSummary}</b>
              {monitor.lastRunAt ? ` · ${formatJakartaDateTime(monitor.lastRunAt)}` : ''}
            </small>
          )}
        </div>
      </div>
    </div>
  );
}
