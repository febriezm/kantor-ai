import type { IntegrationStatus } from './SimPanel';

export type SetupRequirementId = 'amora' | 'git' | 'mcp' | 'email';
export type SetupFloorNum = 1 | 2;
export type SetupScope = SetupFloorNum | 'all';

export interface SetupRequirementItem {
  id: SetupRequirementId;
  floor: SetupFloorNum;
  title: string;
  description: string;
  ok: boolean;
  statusText: string;
}

export interface FloorSetupSummary {
  floor: SetupFloorNum;
  label: string;
  shortLabel: string;
  allReady: boolean;
  doneCount: number;
  totalCount: number;
  items: SetupRequirementItem[];
  missingItems: SetupRequirementItem[];
}

export interface SetupRequirementsSummary {
  scope: SetupScope;
  allReady: boolean;
  doneCount: number;
  totalCount: number;
  items: SetupRequirementItem[];
  missingItems: SetupRequirementItem[];
  floors: FloorSetupSummary[];
  incompleteFloors: FloorSetupSummary[];
}

function buildFloorSetup(
  integrations: IntegrationStatus | null | undefined,
  floor: SetupFloorNum,
): FloorSetupSummary {
  const flKey = String(floor);
  const floorLabel = floor === 1 ? 'Lantai 1 · Inventori' : 'Lantai 2 · Akuntansi';
  const shortLabel = `Lt. ${floor}`;
  const appName = floor === 1 ? 'Inventori' : 'Akuntansi';

  const amoraFloor = integrations?.amora?.floors?.[flKey];
  const amoraMcpOk = Boolean(integrations?.amora?.mode === 'mcp' && integrations?.amora?.configured);
  const amoraFloorOk = Boolean(amoraFloor?.configured && !amoraFloor?.tokenMeta?.expired);
  const amoraOk = amoraMcpOk || amoraFloorOk;
  const amoraStatus = amoraOk
    ? amoraMcpOk
      ? 'Aktif (MCP Auto-Sync)'
      : `JWT ${shortLabel} aktif`
    : amoraFloor?.tokenMeta?.expired
      ? `JWT ${shortLabel} kedaluwarsa`
      : `JWT ${shortLabel} belum diisi`;

  const gitOk = Boolean(integrations?.git?.floors?.[flKey]?.configured);
  const gitStatus = gitOk
    ? `Username & token ${shortLabel} siap`
    : `Username & token ${shortLabel} belum diisi`;

  const mcpInfo = floor === 1 ? integrations?.mcp?.http : integrations?.mcp?.akuntansi;
  const mcpOk = Boolean(mcpInfo?.configured);
  const mcpStatus = mcpOk
    ? `MCP DB ${appName} siap`
    : `MCP DB ${appName} (${shortLabel}) belum disetel (.env)`;

  const em = integrations?.email;
  const emEnabled = Boolean(em?.enabled);
  const emSmtpOk = Boolean(em?.smtpConfigured);
  const hasRecipLists =
    Array.isArray(em?.toGlobalList) || Array.isArray(em?.toFloor1List) || Array.isArray(em?.toFloor2List);
  const floorRecipList = floor === 1 ? em?.toFloor1List : em?.toFloor2List;
  const hasGlobalRecip = (em?.toGlobalList?.length ?? 0) > 0;
  const hasFloorRecip = (floorRecipList?.length ?? 0) > 0;
  const emRecipOk = hasRecipLists ? hasGlobalRecip || hasFloorRecip : Boolean(em?.anyRecipientConfigured);
  const emOk = emEnabled && emSmtpOk && emRecipOk;
  const emMissingParts: string[] = [];
  if (!emEnabled) emMissingParts.push('Notifikasi email belum aktif');
  if (!emSmtpOk) emMissingParts.push('Server SMTP belum lengkap');
  if (!emRecipOk) emMissingParts.push(`Penerima email Global / ${shortLabel} belum diisi`);
  const emStatus = emOk
    ? `Aktif · ${em?.host || 'SMTP'} (${hasFloorRecip ? shortLabel : 'Global'})`
    : emMissingParts.join(' · ');

  const items: SetupRequirementItem[] = [
    {
      id: 'amora',
      floor,
      title: `Token JWT Amora ${shortLabel}`,
      description: `Wajib agar daftar task & komentar Amora ${appName} masuk otomatis ke Kanban Board.`,
      ok: amoraOk,
      statusText: amoraStatus,
    },
    {
      id: 'git',
      floor,
      title: `Kredensial Git Push ${shortLabel}`,
      description: `Wajib untuk push branch fitur hasil eksekusi AI repo ${appName} ke origin.`,
      ok: gitOk,
      statusText: gitStatus,
    },
    {
      id: 'mcp',
      floor,
      title: `Koneksi MCP DB ${appName}`,
      description: `Wajib untuk membaca struktur DB ${appName} & menjalankan audit anomali pukul 09:00 WIB.`,
      ok: mcpOk,
      statusText: mcpStatus,
    },
    {
      id: 'email',
      floor,
      title: `Notifikasi Email ${shortLabel}`,
      description: `Wajib untuk mengirim laporan anomali harian & notif task ${appName} selesai.`,
      ok: emOk,
      statusText: emStatus,
    },
  ];

  const missingItems = items.filter((it) => !it.ok);
  const doneCount = items.length - missingItems.length;

  return {
    floor,
    label: floorLabel,
    shortLabel,
    allReady: missingItems.length === 0,
    doneCount,
    totalCount: items.length,
    items,
    missingItems,
  };
}

/**
 * Evaluasi kelengkapan konfigurasi awal wajib pada menu Setting → Koneksi per lantai
 * (Amora JWT, Git Push, MCP Database, serta Server SMTP & Penerima Email).
 */
export function evaluateInitialSetup(
  integrations: IntegrationStatus | null | undefined,
  scope: SetupScope = 'all',
): SetupRequirementsSummary {
  const floorNums: SetupFloorNum[] = scope === 1 ? [1] : scope === 2 ? [2] : [1, 2];
  const floors = floorNums.map((fl) => buildFloorSetup(integrations, fl));
  const incompleteFloors = floors.filter((f) => !f.allReady);
  const items = floors.flatMap((f) => f.items);
  const missingItems = floors.flatMap((f) => f.missingItems);
  const totalCount = items.length;
  const doneCount = totalCount - missingItems.length;

  return {
    scope,
    allReady: incompleteFloors.length === 0,
    doneCount,
    totalCount,
    items,
    missingItems,
    floors,
    incompleteFloors,
  };
}
