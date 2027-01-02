import fs from 'node:fs';
import path from 'node:path';
import {
  advanceSimulation,
  clarifyTicket,
  clearAnomalies,
  confirmDbAdjusted,
  createInitialSimState,
  createTicket,
  deleteManualTicket,
  formatIndoDateShort,
  getClockPartsInZone,
  markNextPmReject,
  markNextQaFail,
  markTicketWorktreeCleaned,
  mergeTicketBranch,
  moveTicketStage,
  removeDeletedAmoraTickets,
  reportRustrakBugToPm,
  syncTicketChecklist,
  triggerAnomaliReport,
} from '../src/workflow.ts';

const hmNow = () => getClockPartsInZone(new Date(), 'Asia/Jakarta').hm;

export function createWorkflowStore(rootDir, optsOrFile) {
  const opts = typeof optsOrFile === 'string' ? { stateFile: optsOrFile } : optsOrFile || {};
  const stateFile = opts.stateFile || path.join(rootDir, 'server', 'state.json');
  const db = opts.db || null;

  const normalizeState = (parsed, fallbackDate) => ({
    ...parsed,
    anomalies: parsed.anomalies.map((a) => ({
      ...a,
      reportedDate: a.reportedDate || fallbackDate,
    })),
  });

  const load = () => {
    try {
      if (db) {
        const fromDb = db.getJson('workflow_state', null);
        if (fromDb && Array.isArray(fromDb.tickets) && Array.isArray(fromDb.anomalies)) {
          return normalizeState(fromDb, formatIndoDateShort(new Date()));
        }
      }
      if (fs.existsSync(stateFile)) {
        const parsed = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
        if (parsed && Array.isArray(parsed.tickets) && Array.isArray(parsed.anomalies)) {
          const fallbackDate = formatIndoDateShort(fs.statSync(stateFile).mtime);
          const normalized = normalizeState(parsed, fallbackDate);
          if (db) {
            db.setJson('workflow_state', normalized);
            db.logSecurityEvent?.('store', 'migrate_json', path.basename(stateFile));
          }
          return normalized;
        }
      }
    } catch {
      /* pakai state awal jika corrupt */
    }
    return { ...createInitialSimState(), enabled: true };
  };

  let state = load();

  const save = (next) => {
    state = next;
    try {
      if (db) {
        db.setJson('workflow_state', state);
      } else {
        fs.mkdirSync(path.dirname(stateFile), { recursive: true });
        fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));
      }
    } catch {
      /* abaikan gagal tulis non-fatal */
    }
    return state;
  };

  return {
    get: () => state,
    toggleEnabled: (val) => save({ ...state, enabled: val ?? !state.enabled, started: (val ?? !state.enabled) ? state.started : false }),
    selectTicket: (id) => save({ ...state, enabled: true, activeTicketId: id || null }),
    addTicket: (input) => save(createTicket(state, { ...input, time: input.time || hmNow() })),
    clarify: (opts = {}) => save(clarifyTicket(state, { ...opts, time: opts.time || hmNow() })),
    advance: (opts = {}) =>
      save(
        advanceSimulation(
          { ...state, enabled: true },
          {
            ticketId: opts.ticketId,
            failQa: opts.failQa,
            rejectPm: opts.rejectPm,
            reason: opts.reason,
            summary: opts.summary,
            dbQuery: opts.dbQuery,
            toStage: opts.toStage,
            time: opts.time || hmNow(),
          },
        ),
      ),
    togglePmReject: () => {
      const cur = state.tickets.find((x) => x.id === state.activeTicketId);
      return save(markNextPmReject({ ...state, enabled: true }, !(cur?.forcePmReject)));
    },
    confirmDb: (note, ticketId) => save(confirmDbAdjusted(state, note, hmNow(), ticketId)),
    mergeBranch: (branch, ticketId, fallbackBranch) =>
      save(mergeTicketBranch(state, branch === 'production' ? 'production' : 'development', hmNow(), ticketId, fallbackBranch)),
    markWorktreeCleaned: (ticketId, cleaned = true) =>
      save(markTicketWorktreeCleaned(state, ticketId, hmNow(), cleaned)),
    removeTickets: (ids, reason) => save(removeDeletedAmoraTickets(state, ids, hmNow(), reason)),
    deleteManualTicket: (ticketId) => {
      const out = deleteManualTicket(state, ticketId, hmNow());
      if (out.deleted) save(out.state);
      return out;
    },
    moveTicketStage: (ticketId, targetStage) => {
      const out = moveTicketStage(state, ticketId, targetStage, hmNow());
      if (out.moved) save(out.state);
      return out;
    },
    syncTicketChecklist: (ticketId, checklist, description, attachments, amoraComments, amoraStage, runningTicketId, remoteUpdates) => {
      const out = syncTicketChecklist(
        state,
        ticketId,
        checklist,
        description,
        attachments,
        amoraComments,
        amoraStage,
        runningTicketId,
        hmNow(),
        remoteUpdates,
      );
      if (out.changed) save(out.state);
      return out;
    },
    toggleNextBug: () => {
      const cur = state.tickets.find((x) => x.id === state.activeTicketId);
      return save(markNextQaFail({ ...state, enabled: true }, !(cur?.forceQaFail)));
    },
    reportRustrakBug: (input) => {
      const out = reportRustrakBugToPm(state, { ...input, time: input.time || hmNow() });
      save(out.state);
      return out;
    },
    markRustrakResolved: (ticketId) => {
      const nextTickets = state.tickets.map((t) =>
        t.id === ticketId && t.observability
          ? { ...t, observability: { ...t.observability, resolvedInRustrak: true } }
          : t,
      );
      return save({ ...state, tickets: nextTickets });
    },
    auditAnomalies: (opts = {}) => save(triggerAnomaliReport(state, opts)),
    clearAnomalies: (appKey) => save(clearAnomalies(state, appKey)),
    reset: () => save({ ...createInitialSimState(), enabled: state.enabled, started: false }),
  };
}
