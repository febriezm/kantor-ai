import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv, reloadMcpEnv } from './env.mjs';
import { readKnowledgeDocs } from './knowledge.mjs';
import { getMcpConfigStatus, runRealMcpAudit } from './mcp.mjs';
import { getAmoraStatus, normalizeWebhookPayload, syncAmoraTasks } from './amora.mjs';
import { createAiSettingsStore } from './ai-settings.mjs';
import { createTicketExecutor } from './executor.mjs';
import { createWorkflowStore } from './store.mjs';
import { readTeamStandardsSummary } from './team-standards.mjs';
import { commitTicketBranch, runRepoQaVerification } from './repo-tools.mjs';
import { OWNER_LABEL, STAGE_INFO, findApp, formatIndoDateShort, roleKeyForApp } from '../src/workflow.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

loadEnv(rootDir);

const PORT = Number(process.env.WORKER_PORT || 3001);
const defaultStore = createWorkflowStore(rootDir);
const defaultAiStore = createAiSettingsStore(rootDir);
const defaultExecutor = createTicketExecutor(rootDir, defaultAiStore);
defaultAiStore.getModels(false).catch(() => undefined);
defaultAiStore.getQuota(false).catch(() => undefined);

export function createDeskCoordinator() {
  let lastUiSeenAt = 0;
  let phases = {};
  const pendingActors = new Map();
  const waiters = new Map();

  const resolveFor = (actorKey) => {
    const set = waiters.get(actorKey);
    if (!set) return;
    for (const done of [...set]) done();
  };

  return {
    markUiActive: () => {
      lastUiSeenAt = Date.now();
    },
    isUiActive: (maxAgeMs = 8000) => lastUiSeenAt > 0 && Date.now() - lastUiSeenAt < maxAgeMs,
    getPhases: () => ({ ...phases }),
    getPendingActors: () => {
      const now = Date.now();
      return [...pendingActors.entries()].filter(([, exp]) => exp > now).map(([k]) => k);
    },
    updatePhases: (nextPhases) => {
      lastUiSeenAt = Date.now();
      if (nextPhases && typeof nextPhases === 'object') {
        for (const [k, v] of Object.entries(nextPhases)) {
          if (typeof v === 'string') {
            phases[k] = v;
            if (v === 'ready') resolveFor(k);
          }
        }
      }
      return { ...phases };
    },
    invalidateActor: (actorKey) => {
      if (actorKey) phases[actorKey] = 'walking_to_desk';
    },
    waitForReady: (actorKey, timeoutMs = 6500) => {
      if (!actorKey || !lastUiSeenAt || Date.now() - lastUiSeenAt >= 8000) return Promise.resolve();
      if (phases[actorKey] === 'ready') return Promise.resolve();
      return new Promise((resolve) => {
        pendingActors.set(actorKey, Date.now() + timeoutMs + 500);
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          pendingActors.delete(actorKey);
          const set = waiters.get(actorKey);
          if (set) {
            set.delete(finish);
            if (set.size === 0) waiters.delete(actorKey);
          }
          resolve();
        };
        const timer = setTimeout(finish, timeoutMs);
        let set = waiters.get(actorKey);
        if (!set) {
          set = new Set();
          waiters.set(actorKey, set);
        }
        set.add(finish);
      });
    },
  };
}

const defaultCoordinator = createDeskCoordinator();

const json = (res, status, data) => {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Webhook-Secret',
  });
  res.end(JSON.stringify(data));
};

const readBody = (req) => {
  if (typeof req.__rawBody === 'string') {
    if (!req.__rawBody.trim()) return Promise.resolve({});
    try {
      return Promise.resolve(JSON.parse(req.__rawBody));
    } catch {
      return Promise.reject(new Error('Body JSON tidak valid'));
    }
  }
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1e6) reject(new Error('Payload terlalu besar'));
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Body JSON tidak valid'));
      }
    });
    req.on('error', reject);
  });
};

async function executeAudit(targetStore, appKey = 'inventori') {
  reloadMcpEnv(rootDir);
  const mcpResult = await runRealMcpAudit(process.env, appKey);
  if (mcpResult.ok) {
    const now = new Date();
    const reportedAt = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const reportedDate = formatIndoDateShort(now);
    const count = mcpResult.totalCount ?? mcpResult.details.reduce((s, d) => s + d.jumlah, 0);
    const next = targetStore.auditAnomalies({
      pdam: mcpResult.pdam,
      appKey: mcpResult.appKey,
      count,
      reportedAt,
      reportedDate,
      details: mcpResult.details,
      summary: `[MCP Live: ${mcpResult.liveSources.join(', ')}] ${mcpResult.details.map((d) => `${d.jumlah} ${d.judul}`).join('; ')}`,
    });
    return { state: next, mode: 'mcp_live', mcp: mcpResult };
  }
  return { state: targetStore.get(), mode: 'error', mcp: mcpResult };
}

export function createApiHandler(opts = {}) {
  const store = opts.stateFile ? createWorkflowStore(rootDir, opts.stateFile) : defaultStore;
  const aiStore = opts.aiStore ?? defaultAiStore;
  const executor = opts.executor ?? defaultExecutor;
  const coordinator = opts.coordinator ?? createDeskCoordinator();
  return async (req, res) => {
    if (req.method === 'OPTIONS') return json(res, 204, {});
    const url = new URL(req.url || '/', `http://localhost:${PORT}`);
    const p = url.pathname;

    try {
      if (req.method === 'GET' && p === '/api/health') {
        reloadMcpEnv(rootDir);
        const ts = readTeamStandardsSummary(rootDir);
        return json(res, 200, {
          ok: true,
          mode: 'tahap_2_worker',
          amora: getAmoraStatus(process.env),
          mcp: getMcpConfigStatus(process.env),
          teamStandards: {
            available: ts.available,
            rulesCount: ts.rules.length,
            skillsCount: ts.skills.length,
          },
          knowledgeCount: readKnowledgeDocs(rootDir).length,
          auditDailyTime: process.env.AUDIT_DAILY_TIME || '09:00',
        });
      }

      if (req.method === 'GET' && p === '/api/state') {
        if (url.searchParams.get('ui') === '1') coordinator.markUiActive();
        const execStatus = executor.getStatus();
        if (execStatus.status === 'running') executor.refreshRepo?.().catch(() => undefined);
        aiStore.getQuota(false).catch(() => undefined);
        const ts = readTeamStandardsSummary(rootDir);
        return json(res, 200, {
          state: store.get(),
          integrations: {
            amora: getAmoraStatus(process.env),
            mcp: getMcpConfigStatus(process.env),
            teamStandards: {
              available: ts.available,
              rulesCount: ts.rules.length,
              skillsCount: ts.skills.length,
            },
          },
          execution: execStatus,
          ai: aiStore.get(),
          pendingActors: coordinator.getPendingActors(),
        });
      }

      if (req.method === 'POST' && p === '/api/actors/desk-status') {
        const body = await readBody(req);
        return json(res, 200, { ok: true, phases: coordinator.updatePhases(body.phases) });
      }

      if (req.method === 'GET' && p === '/api/ai/settings') {
        const refresh = url.searchParams.get('refresh') === '1';
        const [models] = await Promise.all([aiStore.getModels(refresh), aiStore.getQuota(refresh)]);
        return json(res, 200, { ok: true, ai: aiStore.get(), models });
      }

      if (req.method === 'POST' && p === '/api/ai/settings') {
        const body = await readBody(req);
        return json(res, 200, { ok: true, ai: aiStore.updateSettings(body) });
      }

      if (req.method === 'GET' && p === '/api/knowledge') {
        return json(res, 200, {
          docs: readKnowledgeDocs(rootDir),
          teamStandards: readTeamStandardsSummary(rootDir),
        });
      }

      if (req.method === 'POST' && p === '/api/toggle-enabled') {
        const body = await readBody(req);
        return json(res, 200, { state: store.toggleEnabled(body.enabled) });
      }

      if (req.method === 'POST' && p === '/api/tickets/select') {
        const body = await readBody(req);
        return json(res, 200, { state: store.selectTicket(String(body.id || '')) });
      }

      if (req.method === 'POST' && p === '/api/tickets') {
        const body = await readBody(req);
        const norm = normalizeWebhookPayload(body);
        return json(res, 201, { state: store.addTicket(norm) });
      }

      if (req.method === 'POST' && p === '/api/advance') {
        const body = await readBody(req);
        const beforeState = store.get();
        const targetId = body.ticketId || beforeState.activeTicketId;
        const prevTk = beforeState.tickets.find((t) => t.id === targetId);
        const prevOwnerKey = prevTk && prevTk.stage !== 'done' ? roleKeyForApp(STAGE_INFO[prevTk.stage].owner, prevTk.appKey) : null;

        let commitResult = null;
        if (body.autoCommit && prevTk && (prevTk.stage === 'dev_work' || prevTk.stage === 'qa_rework')) {
          const prevApp = findApp(prevTk.appKey);
          const slug = prevTk.devBranch || `${prevTk.kind === 'request' ? 'feat' : 'fix'}/${prevTk.id.toLowerCase()}-${prevApp.key}`;
          commitResult = await commitTicketBranch(prevApp.repoPath, slug, body.commitMessage);
        }

        const nextState = store.advance({
          ticketId: body.ticketId,
          failQa: body.failQa,
          rejectPm: body.rejectPm,
          reason: body.reason,
          summary: body.summary,
          toStage: body.toStage,
        });
        const tk = nextState.tickets.find((t) => t.id === targetId);
        const nextOwnerKey =
          tk && tk.stage !== 'done' && tk.stage !== 'pm_clarify'
            ? roleKeyForApp(STAGE_INFO[tk.stage].owner, tk.appKey)
            : null;
        executor.refreshRepo?.(tk?.appKey).catch(() => undefined);
        if (nextOwnerKey && nextOwnerKey !== prevOwnerKey && coordinator.isUiActive()) {
          coordinator.invalidateActor(nextOwnerKey);
          executor.notifyDeskPreparation?.(tk, OWNER_LABEL[nextOwnerKey] || nextOwnerKey);
          await coordinator.waitForReady(nextOwnerKey, 4000);
        }
        executor.notifyStageProgress?.(tk, 'advance');
        let qaResult = null;
        if (body.autoQa && tk) {
          const tkApp = findApp(tk.appKey);
          qaResult = await runRepoQaVerification(tkApp.repoPath, tk.devBranch || '');
          executor.notifyQaResult?.(tk, qaResult, commitResult?.commitHash || null);
        }
        return json(res, 200, {
          state: store.get(),
          ...(commitResult ? { commit: commitResult, commitHash: commitResult.commitHash || null } : {}),
          ...(qaResult ? { qa: qaResult } : {}),
        });
      }

      if (req.method === 'POST' && p === '/api/tickets/clarify') {
        const body = await readBody(req);
        const nextState = store.clarify({ ticketId: body.ticketId, title: body.title });
        const targetId = body.ticketId || nextState.activeTicketId;
        const tk = nextState.tickets.find((t) => t.id === targetId);
        executor.notifyStageProgress?.(tk, 'clarify');
        return json(res, 200, { ok: true, state: nextState });
      }

      if (req.method === 'POST' && p === '/api/tickets/execute') {
        const body = await readBody(req);
        const curState = store.get();
        const targetId = String(body.ticketId || curState.activeTicketId || '');
        const ticket = curState.tickets.find((t) => t.id === targetId) ?? null;
        if (ticket) {
          store.selectTicket(ticket.id);
          if (ticket.stage !== 'done' && coordinator.isUiActive()) {
            const ownerStage = ticket.stage === 'pm_clarify' ? 'intake_pm' : ticket.stage;
            const ownerKey = roleKeyForApp(STAGE_INFO[ownerStage].owner, ticket.appKey);
            if (coordinator.getPhases()[ownerKey] !== 'ready') {
              executor.notifyDeskPreparation?.(ticket, OWNER_LABEL[ownerKey] || ownerKey);
              await coordinator.waitForReady(ownerKey, 4000);
            }
          }
        }
        const baseUrl = `http://${req.headers.host || `127.0.0.1:${PORT}`}`;
        const out = await executor.startExecution(ticket, baseUrl, store);
        return json(res, out.ok ? 200 : 400, { ...out, state: store.get() });
      }

      if (req.method === 'POST' && p === '/api/tickets/execute/stop') {
        await readBody(req);
        return json(res, 200, { ok: true, execution: executor.stopExecution(), state: store.get() });
      }

      if (req.method === 'POST' && p === '/api/toggle-pm-reject') {
        return json(res, 200, { state: store.togglePmReject() });
      }

      if (req.method === 'POST' && p === '/api/tickets/db-adjusted') {
        const body = await readBody(req);
        return json(res, 200, { state: store.confirmDb(body.note) });
      }

      if (req.method === 'POST' && p === '/api/tickets/merge') {
        const body = await readBody(req);
        return json(res, 200, { state: store.mergeBranch(body.branch) });
      }

      if (req.method === 'POST' && p === '/api/toggle-bug') {
        return json(res, 200, { state: store.toggleNextBug() });
      }

      if (req.method === 'POST' && p === '/api/anomalies/audit') {
        const body = await readBody(req);
        const appKey = body.appKey === 'akuntansi' ? 'akuntansi' : 'inventori';
        const anomKey = roleKeyForApp('anomali', appKey);
        if (coordinator.isUiActive() && coordinator.getPhases()[anomKey] !== 'ready') {
          await coordinator.waitForReady(anomKey, 6500);
        }
        const out = await executeAudit(store, appKey);
        return json(res, 200, out);
      }

      if (req.method === 'POST' && p === '/api/anomalies/clear') {
        const body = await readBody(req);
        const appKey = body.appKey === 'inventori' || body.appKey === 'akuntansi' ? body.appKey : undefined;
        return json(res, 200, { ok: true, state: store.clearAnomalies(appKey) });
      }

      if (req.method === 'POST' && p === '/api/amora/webhook') {
        const expected = (process.env.AMORA_WEBHOOK_SECRET || '').trim();
        if (expected && req.headers['x-webhook-secret'] !== expected) {
          return json(res, 401, { ok: false, error: 'Webhook secret tidak sesuai' });
        }
        const body = await readBody(req);
        const norm = normalizeWebhookPayload(body);
        return json(res, 201, { ok: true, state: store.addTicket(norm) });
      }

      if (req.method === 'POST' && p === '/api/amora/sync') {
        const sync = await syncAmoraTasks(process.env);
        if (!sync.ok) return json(res, 200, { ...sync, state: store.get() });
        const existingTitles = new Set(store.get().tickets.map((t) => `${t.pdam}:${t.title}`));
        let imported = 0;
        for (const tk of sync.tasks) {
          if (!existingTitles.has(`${tk.pdam}:${tk.title}`)) {
            store.addTicket(tk);
            existingTitles.add(`${tk.pdam}:${tk.title}`);
            imported++;
          }
        }
        return json(res, 200, { ok: true, imported, totalFetched: sync.tasks.length, state: store.get() });
      }

      if (req.method === 'POST' && p === '/api/reset') {
        return json(res, 200, { state: store.reset() });
      }

      return json(res, 404, { error: `Endpoint tidak ditemukan: ${p}` });
    } catch (e) {
      return json(res, 500, { ok: false, error: e instanceof Error ? e.message : String(e) });
    }
  };
}

export function createWorkerServer(opts = {}) {
  return http.createServer(createApiHandler(opts));
}

export function startAuditScheduler(targetStore = defaultStore, coord = defaultCoordinator) {
  let lastAuditDay = '';
  return setInterval(async () => {
    const now = new Date();
    const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const target = process.env.AUDIT_DAILY_TIME || '09:00';
    if (hm === target && lastAuditDay !== day) {
      lastAuditDay = day;
      if (coord.isUiActive()) await coord.waitForReady('anomali', 6500);
      executeAudit(targetStore).catch((err) => console.error('[Audit 09:00 gagal]', err));
    }
  }, 30_000);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const server = createWorkerServer({ coordinator: defaultCoordinator });
  server.listen(PORT, () => {
    console.log(`[Aurora Worker Tahap 2] Aktif di http://localhost:${PORT}`);
  });
  startAuditScheduler(defaultStore, defaultCoordinator);
}
