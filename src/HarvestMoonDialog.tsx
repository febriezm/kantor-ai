import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { AppIcon, IconLabel } from './Icons';
import type { DeskState } from './office';

export interface HarvestMoonMessage {
  role: 'ceo' | 'actor';
  text: string;
}

interface HarvestMoonDialogProps {
  desk: DeskState;
  actorIndex: number;
  messages: HarvestMoonMessage[];
  busy: boolean;
  draft: string;
  onDraftChange: (val: string) => void;
  onSend: (textOverride?: string) => void;
  onOpenDetail: () => void;
  onClose: () => void;
}

const SKIN_PALETTE = ['#f1c7a5', '#d9a07b', '#c68863', '#e8b896', '#b97a56', '#f0c09c'];
const HAIR_PALETTE = ['#2b1d16', '#1b1330', '#5a3825', '#2b1d16', '#7a4a2a', '#1b1330'];

function KantorActorPortrait({
  desk,
  actorIndex,
  speaking,
  thinking,
}: {
  desk: DeskState;
  actorIndex: number;
  speaking: boolean;
  thinking: boolean;
}) {
  const skin = SKIN_PALETTE[actorIndex % SKIN_PALETTE.length] ?? '#f1c7a5';
  const hair = HAIR_PALETTE[actorIndex % HAIR_PALETTE.length] ?? '#2b1d16';
  const shirt = desk.desk.color || '#3a86ff';
  const urgent = desk.urgent.length > 0;
  const uid = desk.desk.key.replace(/[^a-zA-Z0-9_-]/g, '');

  return (
    <div className={`ko-hm-portrait${speaking ? ' is-speaking' : ''}${thinking ? ' is-thinking' : ''}`} aria-hidden="true">
      <svg viewBox="0 0 180 188" width="144" height="150" className="ko-hm-portrait-svg">
        <defs>
          <radialGradient id={`k-skin-${uid}`} cx="38%" cy="32%" r="68%">
            <stop offset="0%" stopColor="#fff4ea" stopOpacity="0.32" />
            <stop offset="45%" stopColor={skin} stopOpacity="1" />
            <stop offset="100%" stopColor={skin} stopOpacity="1" />
          </radialGradient>
          <linearGradient id={`k-shirt-${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={shirt} />
            <stop offset="100%" stopColor={shirt} stopOpacity="0.82" />
          </linearGradient>
          <linearGradient id={`k-hair-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={hair} />
            <stop offset="100%" stopColor="#0f0a1a" stopOpacity="0.92" />
          </linearGradient>
          <filter id={`k-shadow-${uid}`} x="-20%" y="-20%" width="140%" height="145%">
            <feDropShadow dx="0" dy="6" stdDeviation="5" floodColor="#020617" floodOpacity="0.58" />
          </filter>
        </defs>

        <g filter={`url(#k-shadow-${uid})`}>
          {/* Lengan kapsul kiri & kanan seperti karakter 3D Kantor AI */}
          <rect x="28" y="120" width="24" height="72" rx="12" transform="rotate(8 40 132)" fill={shirt} />
          <rect x="128" y="120" width="24" height="72" rx="12" transform="rotate(-8 140 132)" fill={shirt} />
          <rect x="28" y="120" width="24" height="72" rx="12" transform="rotate(8 40 132)" fill="#000000" opacity="0.08" />
          <rect x="128" y="120" width="24" height="72" rx="12" transform="rotate(-8 140 132)" fill="#000000" opacity="0.14" />

          {/* Badan kapsul bulat (baju seragam warna agen) */}
          <path d="M46 188 L46 142 C46 116, 65 104, 90 104 C115 104, 134 116, 134 142 L134 188 Z" fill={`url(#k-shirt-${uid})`} />
          <ellipse cx="75" cy="134" rx="18" ry="24" fill="#ffffff" opacity="0.1" />

          {/* Leher lembut menyambung kepala chibi */}
          <ellipse cx="90" cy="112" rx="15" ry="10" fill={skin} />

          {/* Kepala bulat chibi 3D Kantor AI */}
          <circle cx="90" cy="70" r="46" fill={skin} />
          <circle cx="90" cy="70" r="46" fill={`url(#k-skin-${uid})`} />

          {/* Kubah rambut bulat dengan poni rata khas karakter Kantor AI */}
          <path
            d="M44 66 C44 37, 64 21, 90 21 C116 21, 136 37, 136 66 C130 56, 122 52, 115 58 C108 50, 99 52, 92 58 C84 50, 74 52, 66 58 C58 52, 50 56, 44 66 Z"
            fill={`url(#k-hair-${uid})`}
          />
          <path d="M62 34 Q90 26 118 35" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" fill="none" opacity="0.12" />

          {/* Rona pipi halus */}
          <ellipse cx="64" cy="84" rx="6.5" ry="3.4" fill="#fb7185" opacity="0.22" />
          <ellipse cx="116" cy="84" rx="6.5" ry="3.4" fill="#fb7185" opacity="0.22" />

          {/* Wajah minimalis khas actorExpressions.ts (mata titik + mulut mungil / ekspresi) */}
          {thinking ? (
            <>
              <path d="M65 65 L75 63" stroke="#1e1b2e" strokeWidth="2.8" strokeLinecap="round" />
              <path d="M104 65 L115 65" stroke="#1e1b2e" strokeWidth="2.8" strokeLinecap="round" />
              <circle cx="72" cy="75" r="3.8" fill="#1e1b2e" />
              <circle cx="109" cy="75" r="3.8" fill="#1e1b2e" />
              <circle cx="91" cy="91" r="3.6" fill="none" stroke="#1e1b2e" strokeWidth="2.6" />
            </>
          ) : urgent ? (
            <>
              <path d="M65 64 L75 68" stroke="#1e1b2e" strokeWidth="2.8" strokeLinecap="round" />
              <path d="M115 64 L105 68" stroke="#1e1b2e" strokeWidth="2.8" strokeLinecap="round" />
              <circle cx="71" cy="76" r="4" fill="#1e1b2e" />
              <circle cx="109" cy="76" r="4" fill="#1e1b2e" />
              <path d="M81 92 Q86 88 90 92 Q94 96 99 92" fill="none" stroke="#1e1b2e" strokeWidth="2.5" strokeLinecap="round" />
            </>
          ) : (
            <>
              <circle cx="71" cy="75" r="4" fill="#1e1b2e" />
              <circle cx="109" cy="75" r="4" fill="#1e1b2e" />
              <circle cx="69.8" cy="73.6" r="1.1" fill="#ffffff" opacity="0.7" />
              <circle cx="107.8" cy="73.6" r="1.1" fill="#ffffff" opacity="0.7" />
              {speaking ? (
                <ellipse cx="90" cy="90" rx="4.6" ry="3.4" fill="#1e1b2e" />
              ) : (
                <path d="M83 88 Q90 95 97 88" fill="none" stroke="#1e1b2e" strokeWidth="2.8" strokeLinecap="round" />
              )}
            </>
          )}
        </g>
      </svg>
    </div>
  );
}

export default function HarvestMoonDialog({
  desk,
  actorIndex,
  messages,
  busy,
  draft,
  onDraftChange,
  onSend,
  onOpenDetail,
  onClose,
}: HarvestMoonDialogProps) {
  const [showHistory, setShowHistory] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const lastActorMsg = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i]?.role === 'actor') return messages[i]!;
    }
    return {
      role: 'actor' as const,
      text: `Selamat datang, Pak/Bu CEO! Saya ${desk.agen.nama} (${desk.agen.tugas}). Ada yang ingin dibahas?`,
    };
  }, [messages, desk]);

  const lastCeoQuestion = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i]?.role === 'ceo') return messages[i]!.text;
    }
    return null;
  }, [messages]);

  const [typedLen, setTypedLen] = useState(0);
  useEffect(() => {
    setTypedLen(0);
    const full = lastActorMsg.text;
    if (!full) return;
    let i = 0;
    const id = window.setInterval(() => {
      i += 2;
      if (i >= full.length) {
        setTypedLen(full.length);
        window.clearInterval(id);
      } else {
        setTypedLen(i);
      }
    }, 18);
    return () => window.clearInterval(id);
  }, [lastActorMsg.text]);

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const fullText = lastActorMsg.text;
  const stillTyping = typedLen < fullText.length;
  const visibleText = busy ? '...' : stillTyping ? fullText.slice(0, typedLen) : fullText;

  const floorLabel = desk.desk.floor === 2 ? 'Lt. 2 · Akuntansi' : 'Lt. 1 · Inventori';

  return (
    <div
      className="ko-hm-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Interaksi CEO dengan ${desk.agen.nama}`}
      onClick={onClose}
    >
      <div
        className="ko-hm-stage"
        style={{ '--hm-accent': desk.desk.color } as CSSProperties}
        onClick={(e) => e.stopPropagation()}
      >
        <KantorActorPortrait desk={desk} actorIndex={actorIndex} speaking={stillTyping && !busy} thinking={busy} />

        <div
          className="ko-hm-box"
          onClick={() => {
            if (stillTyping) setTypedLen(fullText.length);
          }}
        >
          <div className="ko-hm-head-row">
            <div className="ko-hm-nameplate">
              <span className="ko-ceo-actor-dot" style={{ background: desk.desk.color }} />
              <strong>{desk.agen.nama}</strong>
              <span className="ko-hm-badge">{floorLabel}</span>
              <span className="ko-hm-status">{desk.doing.label}</span>
            </div>

            <div className="ko-hm-top-actions">
              {messages.length > 1 && (
                <button
                  type="button"
                  className={`ko-hm-mini-btn${showHistory ? ' is-active' : ''}`}
                  onClick={() => setShowHistory((v) => !v)}
                >
                  <IconLabel icon="message" size={12} gap={5}>
                    {showHistory ? 'Tutup Riwayat' : `Riwayat (${messages.length})`}
                  </IconLabel>
                </button>
              )}
              <button type="button" className="ko-hm-mini-btn is-detail" onClick={onOpenDetail}>
                <IconLabel icon="file" size={12} gap={5}>Detail Laporan</IconLabel>
              </button>
              <button type="button" className="ko-kanban-close-btn ko-hm-close" onClick={onClose} aria-label="Akhiri obrolan (Esc)">
                <span className="ko-btn-ico" aria-hidden="true">
                  <AppIcon name="close" size={13} />
                </span>
                <span>Tutup</span>
              </button>
            </div>
          </div>

          {showHistory ? (
            <div className="ko-hm-history">
              {messages.map((m, idx) => (
                <div key={idx} className={`ko-hm-hist-item ${m.role === 'ceo' ? 'is-ceo' : 'is-actor'}`}>
                  <b>{m.role === 'ceo' ? 'CEO:' : `${desk.agen.nama}:`}</b> <span>{m.text}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="ko-hm-speech">
              {lastCeoQuestion && !busy && <div className="ko-hm-asked">CEO: “{lastCeoQuestion}”</div>}
              <p className="ko-hm-text">{visibleText}</p>
            </div>
          )}

          <div className="ko-hm-footer">
            <div className="ko-hm-choices">
              <button type="button" disabled={busy} onClick={() => onSend('Bagaimana progres pekerjaanmu saat ini?')}>
                Tanya Progres
              </button>
              <button type="button" disabled={busy} onClick={() => onSend('Apakah ada kendala atau butir yang menunggu keputusan saya?')}>
                Cek Kendala &amp; Keputusan
              </button>
              <button type="button" disabled={busy} onClick={() => onSend('Laporkan status temuan anomali dan antrean task lantai ini.')}>
                Laporan Singkat Lantai
              </button>
            </div>

            <form
              className="ko-hm-form"
              onSubmit={(e) => {
                e.preventDefault();
                onSend();
              }}
            >
              <input
                ref={inputRef}
                type="text"
                value={draft}
                onChange={(e) => onDraftChange(e.target.value)}
                placeholder={`Tulis pertanyaan atau arahan ke ${desk.agen.nama}…`}
                disabled={busy}
              />
              <button type="submit" disabled={busy || !draft.trim()}>
                <IconLabel icon={busy ? 'loader' : 'send'} size={13} gap={5}>Kirim</IconLabel>
              </button>
            </form>
          </div>

          <span className="ko-hm-next-dot" aria-hidden="true" title="Sedang berdialog" />
        </div>
      </div>
    </div>
  );
}
