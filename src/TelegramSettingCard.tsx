import { useEffect, useState } from 'react';
import AutoNotice from './AutoNotice';
import { AppIcon, IconLabel } from './Icons';
import type { FloorAccessState, TelegramIntegrationStatus } from './SimPanel';
import { formatJakartaDateTime } from './workflow';

interface Props {
  telegram?: TelegramIntegrationStatus | null;
  workerOnline?: boolean;
  activeFloor?: 1 | 2 | 'all';
  floorAccess?: FloorAccessState | null;
  onTelegramUpdated?: (next: TelegramIntegrationStatus) => void;
  onNotify?: (msg: string) => void;
}

const DEFAULT_EVENTS = {
  newAmoraTask: true,
  rustrakBug: true,
  pmClarify: true,
  taskDone: true,
  anomalyAudit: true,
};

export default function TelegramSettingCard({
  telegram,
  workerOnline = false,
  activeFloor = 'all',
  floorAccess,
  onTelegramUpdated,
  onNotify,
}: Props) {
  const [enabled, setEnabled] = useState(true);
  const [interactiveEnabled, setInteractiveEnabled] = useState(true);
  const [events, setEvents] = useState(DEFAULT_EVENTS);

  // Bot Token & Chat ID Global
  const [botTokenGlobal, setBotTokenGlobal] = useState('');
  const [clearTokenGlobal, setClearTokenGlobal] = useState(false);
  const [showGlobalToken, setShowGlobalToken] = useState(false);
  const [chatGlobal, setChatGlobal] = useState('');

  // Bot Token & Chat ID per Lantai (Mandiri)
  const [botToken1, setBotToken1] = useState('');
  const [clearToken1, setClearToken1] = useState(false);
  const [showToken1, setShowToken1] = useState(false);
  const [chatFloor1, setChatFloor1] = useState('');

  const [botToken2, setBotToken2] = useState('');
  const [clearToken2, setClearToken2] = useState(false);
  const [showToken2, setShowToken2] = useState(false);
  const [chatFloor2, setChatFloor2] = useState('');

  const [busyScope, setBusyScope] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!telegram) return;
    setEnabled(telegram.enabled !== false);
    setInteractiveEnabled(telegram.interactiveEnabled !== false);
    if (telegram.events) setEvents({ ...DEFAULT_EVENTS, ...telegram.events });
    setChatGlobal(telegram.global?.chatText || '');
    setChatFloor1(telegram.floors?.['1']?.chatText || '');
    setChatFloor2(telegram.floors?.['2']?.chatText || '');
  }, [
    telegram?.updatedAt,
    telegram?.enabled,
    telegram?.interactiveEnabled,
    telegram?.global?.chatText,
    telegram?.floors?.['1']?.chatText,
    telegram?.floors?.['2']?.chatText,
  ]);

  const fl1Locked = Boolean(floorAccess?.floors?.['1']?.required && !floorAccess?.floors?.['1']?.unlocked);
  const fl2Locked = Boolean(floorAccess?.floors?.['2']?.required && !floorAccess?.floors?.['2']?.unlocked);
  const allLocked = Boolean(floorAccess?.anyRequired && fl1Locked && fl2Locked);

  const showF1 = activeFloor === 'all' || activeFloor === 1;
  const showF2 = activeFloor === 'all' || activeFloor === 2;

  const postTelegram = async (endpoint: string, payload: Record<string, unknown>, scopeKey: string, successFallback: string) => {
    if (!workerOnline) {
      setNotice({ kind: 'err', text: 'Worker backend belum aktif.' });
      return null;
    }
    setBusyScope(scopeKey);
    setNotice(null);
    try {
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await resp.json().catch(() => ({}));
      if (data?.telegram) onTelegramUpdated?.(data.telegram);
      if (!resp.ok || data?.ok === false) {
        const errTxt = data?.error || data?.message || `Gagal menyimpan pengaturan Telegram (HTTP ${resp.status}).`;
        setNotice({ kind: 'err', text: errTxt });
        onNotify?.(errTxt);
        return null;
      }
      const verScope = scopeKey === 'floor1' ? '1' : scopeKey === 'floor2' ? '2' : 'global';
      const verInfo = data?.verify?.[verScope];
      const msg =
        data?.message ||
        (verInfo
          ? verInfo.ok
            ? `${successFallback} · Bot terverifikasi (${verInfo.username || verInfo.firstName}).`
            : `${successFallback}, tetapi verifikasi token gagal: ${verInfo.error}`
          : successFallback);
      setNotice({ kind: verInfo && !verInfo.ok ? 'err' : 'ok', text: msg });
      onNotify?.(msg);
      return data;
    } catch (err) {
      const errTxt = err instanceof Error ? err.message : 'Gagal terhubung ke backend worker.';
      setNotice({ kind: 'err', text: errTxt });
      return null;
    } finally {
      setBusyScope(null);
    }
  };

  const handleSaveFloor = async (fl: 1 | 2) => {
    const isF1 = fl === 1;
    const rawTok = isF1 ? botToken1.trim() : botToken2.trim();
    const clearTok = isF1 ? clearToken1 : clearToken2;
    const chatVal = isF1 ? chatFloor1.trim() : chatFloor2.trim();
    const payload: Record<string, unknown> = isF1
      ? { chatFloor1: chatVal, ...(rawTok ? { botToken1: rawTok } : {}), ...(clearTok ? { clearToken1: true } : {}) }
      : { chatFloor2: chatVal, ...(rawTok ? { botToken2: rawTok } : {}), ...(clearTok ? { clearToken2: true } : {}) };
    const out = await postTelegram('/api/telegram/config', payload, isF1 ? 'floor1' : 'floor2', `Pengaturan Telegram Lt.${fl} disimpan.`);
    if (out) {
      if (isF1) {
        setBotToken1('');
        setClearToken1(false);
      } else {
        setBotToken2('');
        setClearToken2(false);
      }
    }
  };

  const handleSaveGlobal = async () => {
    const payload: Record<string, unknown> = {
      enabled,
      interactiveEnabled,
      events,
      chatGlobal: chatGlobal.trim(),
      ...(botTokenGlobal.trim() ? { botTokenGlobal: botTokenGlobal.trim() } : {}),
      ...(clearTokenGlobal ? { clearTokenGlobal: true } : {}),
    };
    const out = await postTelegram('/api/telegram/config', payload, 'global', 'Pengaturan Global & Event Telegram disimpan.');
    if (out) {
      setBotTokenGlobal('');
      setClearTokenGlobal(false);
    }
  };

  const handleTest = async (scope: 'floor1' | 'floor2' | 'global') => {
    await postTelegram('/api/telegram/test', { scope }, `test-${scope}`, 'Pesan tes Telegram terkirim.');
  };

  const badgeTone = telegram?.configured ? 'ok' : 'warn';
  const badgeText = telegram?.configured
    ? telegram.interactiveEnabled
      ? `Aktif · 2-Arah (${telegram.poller?.activeBots ?? 0} bot)`
      : 'Aktif · 1-Arah'
    : 'Belum Diatur';

  const renderFloorBlock = (fl: 1 | 2) => {
    const isF1 = fl === 1;
    const flInfo = telegram?.floors?.[String(fl)];
    const locked = isF1 ? fl1Locked : fl2Locked;
    const tokenVal = isF1 ? botToken1 : botToken2;
    const setTokenVal = isF1 ? setBotToken1 : setBotToken2;
    const clearVal = isF1 ? clearToken1 : clearToken2;
    const setClearVal = isF1 ? setClearToken1 : setClearToken2;
    const showTok = isF1 ? showToken1 : showToken2;
    const setShowTok = isF1 ? setShowToken1 : setShowToken2;
    const chatVal = isF1 ? chatFloor1 : chatFloor2;
    const setChatVal = isF1 ? setChatFloor1 : setChatFloor2;
    const scopeKey = isF1 ? 'floor1' : 'floor2';
    const label = isF1 ? 'Lt. 1 · Inventori (Febri)' : 'Lt. 2 · Akuntansi (Ramdani)';

    return (
      <div key={fl} className={`ko-tg-floor-box${locked ? ' is-locked' : ''}`}>
        <div className="ko-tg-floor-head">
          <IconLabel icon={isF1 ? 'building' : 'bar-chart'} size={13}>
            <b>{label}</b>
          </IconLabel>
          <span className={`ko-sim-badge ${flInfo?.configured ? 'ok' : 'warn'}`}>
            {flInfo?.botUsername
              ? flInfo.botUsername
              : flInfo?.usingGlobalFallback
                ? 'Pakai Bot Global'
                : flInfo?.configured
                  ? 'Aktif'
                  : 'Kosong'}
          </span>
        </div>

        <label className="ko-tg-field">
          <span>
            Bot Token Mandiri Lt.{fl}{' '}
            {flInfo?.hasOwnToken && (
              <small className="ko-tg-mask">Tersimpan: {flInfo.tokenMask} (AES-256-GCM)</small>
            )}
          </span>
          <div className="ko-tg-input-row">
            <input
              type={showTok ? 'text' : 'password'}
              value={tokenVal}
              disabled={!workerOnline || locked || busyScope !== null}
              onChange={(e) => setTokenVal(e.target.value)}
              placeholder={
                flInfo?.hasOwnToken
                  ? 'Kosongkan untuk tetap pakai token tersimpan'
                  : 'Tempel Bot Token dari @BotFather (opsional jika pakai Global)'
              }
              autoComplete="new-password"
            />
            <button
              type="button"
              className="ko-tg-eye-btn"
              onClick={() => setShowTok((v) => !v)}
              title={showTok ? 'Sembunyikan token' : 'Tampilkan token'}
              aria-label={showTok ? 'Sembunyikan token' : 'Tampilkan token'}
            >
              <AppIcon name={showTok ? 'eye-off' : 'eye'} size={14} />
            </button>
          </div>
        </label>

        {flInfo?.hasOwnToken && (
          <label className="ko-tg-check-inline">
            <input
              type="checkbox"
              checked={clearVal}
              disabled={!workerOnline || locked || busyScope !== null}
              onChange={(e) => setClearVal(e.target.checked)}
            />
            <span>Hapus Bot Token mandiri Lt.{fl} (kembali ke Bot Global)</span>
          </label>
        )}

        <label className="ko-tg-field">
          <span>Chat ID Telegram Lt.{fl} (Personal / Grup / <code>chat_id:topic_id</code>)</span>
          <input
            type="text"
            value={chatVal}
            disabled={!workerOnline || locked || busyScope !== null}
            onChange={(e) => setChatVal(e.target.value)}
            placeholder="Contoh: 123456789 atau -1001234567890:42"
          />
        </label>

        <div className="ko-tg-floor-actions">
          <button
            type="button"
            className="ko-sim-primary"
            disabled={!workerOnline || locked || busyScope !== null}
            onClick={() => handleSaveFloor(fl)}
          >
            <IconLabel icon={locked ? 'lock' : 'save'} size={13} gap={5}>
              {busyScope === scopeKey ? 'Menyimpan...' : locked ? `Buka Key Lt.${fl}` : `Simpan Lt.${fl}`}
            </IconLabel>
          </button>
          <button
            type="button"
            disabled={!workerOnline || locked || busyScope !== null}
            onClick={() => handleTest(scopeKey)}
          >
            <IconLabel icon="send" size={13} gap={5}>
              {busyScope === `test-${scopeKey}` ? 'Mengirim...' : `Tes Kirim Lt.${fl}`}
            </IconLabel>
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="ko-sim-card ko-setting-full ko-tg-card">
      <div className="ko-sim-card-top">
        <IconLabel icon="bot" size={15}>
          <b>Notifikasi &amp; Bot Telegram (2-Arah Interaktif)</b>
        </IconLabel>
        <span className={`ko-sim-badge ${badgeTone}`}>{badgeText}</span>
      </div>

      <p className="ko-tg-lead">
        Pasang <b>Bot Token manual</b> dari <code>@BotFather</code> (mandiri per lantai atau 1 bot global). Seluruh token
        dienkripsi <b>AES-256-GCM</b> di SQLite dan hanya chat di daftar <b>Chat ID</b> yang boleh mengirim perintah ke bot.
      </p>

      {notice && (
        <AutoNotice
          message={notice.text}
          variant={notice.kind === 'err' ? 'error' : 'success'}
          onDone={() => setNotice(null)}
        />
      )}

      <div className={`ko-tg-floors-grid${showF1 && showF2 ? '' : ' is-single'}`}>
        {showF1 && renderFloorBlock(1)}
        {showF2 && renderFloorBlock(2)}
      </div>

      <div className="ko-tg-global-box">
        <div className="ko-tg-floor-head">
          <IconLabel icon="globe" size={13}>
            <b>Bot Global (Fallback), Mode 2-Arah, &amp; Filter Notifikasi</b>
          </IconLabel>
          {telegram?.global?.botUsername && (
            <span className="ko-sim-badge ok">{telegram.global.botUsername}</span>
          )}
        </div>

        <div className="ko-tg-toggles-row">
          <label className="ko-tg-toggle">
            <input
              type="checkbox"
              checked={enabled}
              disabled={!workerOnline || allLocked || busyScope !== null}
              onChange={(e) => setEnabled(e.target.checked)}
            />
            <span>Aktifkan Notifikasi Telegram</span>
          </label>
          <label className="ko-tg-toggle">
            <input
              type="checkbox"
              checked={interactiveEnabled}
              disabled={!workerOnline || allLocked || busyScope !== null}
              onChange={(e) => setInteractiveEnabled(e.target.checked)}
            />
            <span>Mode Bot Interaktif 2-Arah (Perintah &amp; Tombol Inline)</span>
          </label>
        </div>

        <div className="ko-tg-events-grid">
          {(
            [
              ['rustrakBug', '🚨 Bug Rustrak Baru (+ Link Replay)'],
              ['newAmoraTask', '📥 Task Baru Masuk dari Amora'],
              ['pmClarify', '❓ PM Minta Klarifikasi (Balas via Reply)'],
              ['taskDone', '✅ Task Selesai (+ Tombol Resolve Rustrak)'],
              ['anomalyAudit', '⚠️ Hasil Audit Anomali Harian'],
            ] as const
          ).map(([key, text]) => (
            <label key={key} className="ko-tg-event-pill">
              <input
                type="checkbox"
                checked={events[key]}
                disabled={!workerOnline || allLocked || busyScope !== null}
                onChange={(e) => setEvents((prev) => ({ ...prev, [key]: e.target.checked }))}
              />
              <span>{text}</span>
            </label>
          ))}
        </div>

        <div className="ko-tg-global-inputs">
          <label className="ko-tg-field">
            <span>
              Bot Token Global (Opsional Fallback){' '}
              {telegram?.global?.hasToken && (
                <small className="ko-tg-mask">Tersimpan: {telegram.global.tokenMask}</small>
              )}
            </span>
            <div className="ko-tg-input-row">
              <input
                type={showGlobalToken ? 'text' : 'password'}
                value={botTokenGlobal}
                disabled={!workerOnline || allLocked || busyScope !== null}
                onChange={(e) => setBotTokenGlobal(e.target.value)}
                placeholder={
                  telegram?.global?.hasToken
                    ? 'Kosongkan untuk tetap pakai token global tersimpan'
                    : 'Tempel Bot Token dari @BotFather (format: 123456:ABC-DEF...)'
                }
                autoComplete="new-password"
              />
              <button
                type="button"
                className="ko-tg-eye-btn"
                onClick={() => setShowGlobalToken((v) => !v)}
                title={showGlobalToken ? 'Sembunyikan token' : 'Tampilkan token'}
              >
                <AppIcon name={showGlobalToken ? 'eye-off' : 'eye'} size={14} />
              </button>
            </div>
          </label>

          <label className="ko-tg-field">
            <span>Chat ID Global (Menerima Semua Lantai)</span>
            <input
              type="text"
              value={chatGlobal}
              disabled={!workerOnline || allLocked || busyScope !== null}
              onChange={(e) => setChatGlobal(e.target.value)}
              placeholder="Pisah koma jika > 1 chat, mis. 123456789, -100999888:5"
            />
          </label>
        </div>

        {telegram?.global?.hasToken && (
          <label className="ko-tg-check-inline">
            <input
              type="checkbox"
              checked={clearTokenGlobal}
              disabled={!workerOnline || allLocked || busyScope !== null}
              onChange={(e) => setClearTokenGlobal(e.target.checked)}
            />
            <span>Hapus Bot Token Global tersimpan</span>
          </label>
        )}

        <div className="ko-tg-floor-actions">
          <button
            type="button"
            className="ko-sim-primary"
            disabled={!workerOnline || allLocked || busyScope !== null}
            onClick={handleSaveGlobal}
          >
            <IconLabel icon={allLocked ? 'lock' : 'save'} size={13} gap={5}>
              {busyScope === 'global' ? 'Menyimpan...' : 'Simpan Global & Event'}
            </IconLabel>
          </button>
          <button
            type="button"
            disabled={!workerOnline || allLocked || busyScope !== null}
            onClick={() => handleTest('global')}
          >
            <IconLabel icon="send" size={13} gap={5}>
              {busyScope === 'test-global' ? 'Mengirim...' : 'Tes Kirim Global'}
            </IconLabel>
          </button>
          {telegram?.lastStatus && (
            <span className="ko-tg-last">
              Terakhir: {formatJakartaDateTime(telegram.lastStatus.at)} · {telegram.lastStatus.message}
            </span>
          )}
        </div>
      </div>

      <div className="ko-tg-help-box">
        <div>
          <b>Cara Pasang Bot Mandiri (1 Menit):</b> 1) Chat <code>@BotFather</code> → <code>/newbot</code> → salin Bot
          Token ke kolom di atas. 2) Kirim <code>/start</code> ke bot baru Anda (atau masukkan ke grup). 3) Cek angka
          Chat ID via <code>@userinfobot</code> lalu klik <b>Simpan</b> &amp; <b>Tes Kirim</b>.
        </div>
        <div className="ko-tg-cmds">
          <b>Perintah 2-Arah:</b> <code>/status</code> · <code>/tasks</code> · <code>/exec ID</code> ·{' '}
          <code>/stop</code> · <code>/anomali</code> · <code>/rustrak</code> · <code>/jawab ID teks</code> (atau{' '}
          <i>Reply</i> langsung pesan Klarifikasi PM)
        </div>
      </div>
    </div>
  );
}
