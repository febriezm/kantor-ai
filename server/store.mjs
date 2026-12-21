import fs from 'node:fs';
import path from 'node:path';
import {
  advanceSimulation,
  clarifyTicket,
  clearAnomalies,
  confirmDbAdjusted,
  createInitialSimState,
  createTicket,
  formatIndoDateShort,
  markNextPmReject,
  markNextQaFail,
  mergeTicketBranch,
  triggerAnomaliReport,
} from '../src/workflow.ts';

const hmNow = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

export function createWorkflowStore(rootDir, customStateFile) {
  const stateFile = customStateFile || path.join(rootDir, 'server', 'state.json');

  const load = () => {
    try {
      if (fs.existsSync(stateFile)) {
        const parsed = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
        if (parsed && Array.isArray(parsed.tickets) && Array.isArray(parsed.anomalies)) {
          const fallbackDate = formatIndoDateShort(fs.statSync(stateFile).mtime);
          parsed.anomalies = parsed.anomalies.map((a) => ({
            ...a,
            reportedDate: a.reportedDate || fallbackDate,
          }));
          return parsed;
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
      fs.mkdirSync(path.dirname(stateFile), { recursive: true });
      fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));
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
            toStage: opts.toStage,
            time: opts.time || hmNow(),
          },
        ),
      ),
    togglePmReject: () => {
      const cur = state.tickets.find((x) => x.id === state.activeTicketId);
      return save(markNextPmReject({ ...state, enabled: true }, !(cur?.forcePmReject)));
    },
    confirmDb: (note) => save(confirmDbAdjusted(state, note, hmNow())),
    mergeBranch: (branch) => save(mergeTicketBranch(state, branch === 'production' ? 'production' : 'development', hmNow())),
    toggleNextBug: () => {
      const cur = state.tickets.find((x) => x.id === state.activeTicketId);
      return save(markNextQaFail({ ...state, enabled: true }, !(cur?.forceQaFail)));
    },
    auditAnomalies: (opts = {}) => save(triggerAnomaliReport(state, opts)),
    clearAnomalies: (appKey) => save(clearAnomalies(state, appKey)),
    reset: () => save({ ...createInitialSimState(), enabled: state.enabled, started: false }),
  };
}
