import { findApp } from '../src/workflow.ts';

/**
 * Antrian notifikasi in-memory untuk task baru yang masuk dari Amora (auto-sync, webhook, maupun sync manual).
 */
export function createAmoraTaskNotifier({ maxItems = 25, maxAgeMs = 12 * 3600_000 } = {}) {
  const alerts = [];
  let seq = 1;

  const prune = (nowMs = Date.now()) => {
    for (let i = alerts.length - 1; i >= 0; i--) {
      const ts = Date.parse(alerts[i]?.at || '');
      if (!Number.isFinite(ts) || nowMs - ts > maxAgeMs) {
        alerts.splice(i, 1);
      }
    }
    if (alerts.length > maxItems) {
      alerts.length = maxItems;
    }
  };

  const recordNewTasks = (tickets = [], origin = 'amora_sync') => {
    const list = Array.isArray(tickets) ? tickets : [];
    if (list.length === 0) return [];
    const nowMs = Date.now();
    prune(nowMs);
    const created = [];
    for (const tk of list) {
      if (!tk || !tk.title) continue;
      const app = findApp(tk.appKey || 'inventori');
      const ticketId = String(tk.id || '').trim();
      const extId = tk.externalId ? String(tk.externalId).trim() : null;
      const dedupKey = extId ? `ext:${app.key}:${extId}` : ticketId ? `id:${ticketId}` : `title:${app.key}:${tk.title}`;
      if (alerts.some((a) => a.dedupKey === dedupKey)) continue;
      const item = {
        alertId: `amr-alert-${nowMs}-${seq++}`,
        dedupKey,
        ticketId: ticketId || null,
        externalId: extId,
        appKey: app.key,
        appName: app.nama,
        floor: app.floor,
        pdam: String(tk.pdam || 'PDAM Tirta Sukapura'),
        kind: String(tk.kind || 'request'),
        title: String(tk.title),
        source: String(tk.source || origin || 'amora'),
        origin,
        at: new Date(nowMs).toISOString(),
      };
      alerts.unshift(item);
      created.push(item);
    }
    prune(nowMs);
    return created;
  };

  const listRecent = (nowMs = Date.now()) => {
    prune(nowMs);
    return alerts.map(({ dedupKey: _dk, ...pub }) => ({ ...pub }));
  };

  const removeByTicketIds = (ticketIds = []) => {
    const set = new Set((Array.isArray(ticketIds) ? ticketIds : []).map((id) => String(id || '').trim()).filter(Boolean));
    if (set.size === 0) return 0;
    let removed = 0;
    for (let i = alerts.length - 1; i >= 0; i--) {
      const tid = String(alerts[i]?.ticketId || '').trim();
      if (tid && set.has(tid)) {
        alerts.splice(i, 1);
        removed++;
      }
    }
    return removed;
  };

  const clear = () => {
    alerts.length = 0;
  };

  return {
    recordNewTasks,
    listRecent,
    removeByTicketIds,
    clear,
  };
}
