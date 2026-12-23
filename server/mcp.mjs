function parseMcpText(result) {
  const text = result?.content?.map((c) => c?.text ?? '').join('\n').trim() ?? '';
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function parseSseJson(raw) {
  const lines = raw.split(/\r?\n/).filter((l) => l.startsWith('data:'));
  for (let i = lines.length - 1; i >= 0; i--) {
    const payload = lines[i].slice(5).trim();
    if (!payload || payload === '[DONE]') continue;
    try {
      return JSON.parse(payload);
    } catch {
      /* lanjut ke baris sebelumnya */
    }
  }
  return JSON.parse(raw);
}

/** Panggil tool pada HTTP MCP Server (JSON-RPC / SSE) secara read-only. */
export async function callHttpMcp(url, token, toolName, args = {}, timeoutMs = 45000) {
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
  };
  const cleanToken = String(token || '').replace(/^Bearer\s+/i, '').trim();
  if (cleanToken) headers.Authorization = `Bearer ${cleanToken}`;

  const post = async (body, sessionId) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: sessionId ? { ...headers, 'mcp-session-id': sessionId } : headers,
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });
      const text = await res.text();
      let parsedData = null;
      if (text) {
        try {
          parsedData = parseSseJson(text);
        } catch {
          parsedData = null;
        }
      }
      return {
        ok: res.ok,
        status: res.status,
        sessionId: res.headers.get('mcp-session-id'),
        data: parsedData,
        rawText: text,
      };
    } finally {
      clearTimeout(timer);
    }
  };

  const init = await post({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'aurora-worker', version: '1.0.0' },
    },
  });
  if (!init.ok) {
    const errDetail = init.data?.error?.message || (typeof init.data?.error === 'string' ? init.data.error : '') || init.rawText?.slice(0, 120) || '';
    if (init.status === 401 || init.status === 403) {
      throw new Error(
        `HTTP MCP init gagal (${init.status}${errDetail ? `: ${errDetail}` : ''}) — periksa & perbarui token MCP pada file .env.`,
      );
    }
    throw new Error(`HTTP MCP init gagal (${init.status}${errDetail ? `: ${errDetail}` : ''})`);
  }

  await post({ jsonrpc: '2.0', method: 'notifications/initialized' }, init.sessionId);
  const res = await post(
    { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: toolName, arguments: args } },
    init.sessionId,
  );
  if (!res.ok || res.data?.error) {
    throw new Error(res.data?.error?.message ?? `HTTP MCP tool ${toolName} gagal (${res.status})`);
  }
  const parsed = parseMcpText(res.data?.result);
  if (res.data?.result?.isError) {
    throw new Error(typeof parsed === 'string' ? parsed : JSON.stringify(parsed));
  }
  return parsed;
}

export const getHttpMcpEnv = (env = process.env) => {
  const url = (env.MCP_HTTP_URL || env.MCP_SPI_URL || '').trim();
  const token = (env.MCP_HTTP_TOKEN || env.MCP_SPI_TOKEN || '').trim();
  const database = (env.MCP_HTTP_DATABASE || env.MCP_SPI_DATABASE || 'db_inventori_sukapura').trim();
  return { url, token, database };
};

export const getAkuntansiMcpEnv = (env = process.env) => {
  const url = (env.MCP_AKUNTANSI_URL || '').trim();
  const token = (env.MCP_AKUNTANSI_TOKEN || '').trim();
  const database = (env.MCP_AKUNTANSI_DATABASE || 'db_accis_sukapura_tasik').trim();
  const anomaliSp = (env.MCP_AKUNTANSI_ANOMALI_SP || '').trim();
  return { url, token, database, anomaliSp };
};

/** Ping read-only HTTP MCP Server untuk menguji koneksi Lantai 1 (Inventori) & Lantai 2 (Akuntansi). */
export async function testMcpConnections(env = process.env) {
  const probe = async (cfg, toolOverride) => {
    if (!cfg.url || !cfg.token) {
      return { ok: false, configured: false, database: cfg.database, message: 'Belum disetel (.env)' };
    }
    const queryTool = (toolOverride || `query_${cfg.database}`).trim();
    try {
      await callHttpMcp(cfg.url, cfg.token, queryTool, { query: 'SELECT 1 AS ok', mask_pii: true });
      return { ok: true, configured: true, database: cfg.database, message: `Terhubung (${cfg.database})` };
    } catch (e) {
      return {
        ok: false,
        configured: true,
        database: cfg.database,
        message: e instanceof Error ? e.message : String(e),
      };
    }
  };
  const [inventori, akuntansi] = await Promise.all([
    probe(getHttpMcpEnv(env), env.MCP_HTTP_QUERY_TOOL),
    probe(getAkuntansiMcpEnv(env), env.MCP_AKUNTANSI_QUERY_TOOL),
  ]);
  return { inventori, akuntansi };
}

export function getMcpConfigStatus(env = process.env) {
  const inv = getHttpMcpEnv(env);
  const ak = getAkuntansiMcpEnv(env);
  const invConfigured = Boolean(inv.url && inv.token);
  const akConfigured = Boolean(ak.url && ak.token);
  return {
    http: { name: 'MCP HTTP', database: inv.database, configured: invConfigured },
    akuntansi: { name: 'MCP HTTP Akuntansi', database: ak.database, configured: akConfigured },
    anyConfigured: invConfigured || akConfigured,
  };
}

/** Ubah hasil teks tabular `db-mcp` ("Results:\\n\\ncol1\\tcol2\\n---...") atau JSON menjadi array objek. */
export function parseTabularMcp(raw) {
  if (Array.isArray(raw)) return raw;
  if (raw && typeof raw === 'object' && Array.isArray(raw.rows)) return raw.rows;
  if (typeof raw !== 'string') return [];

  const lines = raw.split(/\r?\n/);
  let headerIdx = -1;
  for (let i = 0; i < lines.length - 1; i++) {
    const hdr = lines[i].trim();
    if (
      hdr &&
      !/^Results:?$/i.test(hdr) &&
      (lines[i].includes('\t') || /^[A-Za-z0-9_]+$/.test(hdr)) &&
      /^-{5,}$/.test(lines[i + 1].trim())
    ) {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx === -1) return [];

  const headers = lines[headerIdx].split('\t').map((h) => h.trim());
  const rows = [];
  for (let i = headerIdx + 2; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim() || /^Total rows:/i.test(line.trim())) break;
    const cols = line.split('\t');
    const obj = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = (cols[c] ?? '').trim();
    }
    rows.push(obj);
  }
  return rows;
}

// SQL read-only identik dengan badan sp_simentor_anomali() karena db-mcp memblokir CALL pada tool query/read-only.
const SP_ANOMALI_REKAP_SQL = `
WITH _cte_barang_ AS (
    SELECT id AS id_barang, kode, nama, satuan, ukuran, id_kategori, 0 AS hrgunit
    FROM inventori_sukapura.master_barang
),
_cte_stok_awal_ AS (
    SELECT id_barang, qty AS stok_awal
    FROM inventori_sukapura.simentor_stok
    WHERE tahun = YEAR(CURRENT_DATE())
),
_cte_stok_masuk_ AS (
    SELECT id_barang, SUM(qty) AS jumlah
    FROM (
        SELECT d.id_barang, d.qty
        FROM inventori_sukapura.simentor_lpb m
        JOIN inventori_sukapura.simentor_lpb_detail d ON m.id = d.id_lpb
        WHERE YEAR(m.tgl) = YEAR(CURRENT_DATE()) AND MONTH(m.tgl) <= MONTH(CURRENT_DATE())
        UNION ALL
        SELECT d.id_barang, d.qty
        FROM inventori_sukapura.simentor_po_gantung m
        JOIN inventori_sukapura.simentor_po_gantung_detail d ON m.id = d.id_pog
        WHERE m.is_lpb != 1 AND YEAR(m.tgl) = YEAR(CURRENT_DATE()) AND MONTH(m.tgl) <= MONTH(CURRENT_DATE())
    ) AS tabel_gabungan
    GROUP BY id_barang
),
_cte_stok_keluar_ AS (
    SELECT d.id_barang, SUM(d.qty) AS jumlah
    FROM inventori_sukapura.simentor_bpb m
    JOIN inventori_sukapura.simentor_bpb_detail d ON m.id = d.id_bpb
    WHERE YEAR(m.tgl) = YEAR(CURRENT_DATE()) AND MONTH(m.tgl) <= MONTH(CURRENT_DATE())
    GROUP BY d.id_barang
),
_cte_retur_ AS (
    SELECT d.id_barang, SUM(d.qty) AS jumlah
    FROM inventori_sukapura.simentor_retur_detail d
    JOIN inventori_sukapura.simentor_retur m ON m.id = d.id_retur
    WHERE YEAR(m.tgl) = YEAR(CURRENT_DATE()) AND MONTH(m.tgl) <= MONTH(CURRENT_DATE())
    GROUP BY d.id_barang
),
_cte_main_ AS (
    SELECT barang.id_barang,
           (COALESCE(awal.stok_awal, 0) + COALESCE(masuk.jumlah, 0) + COALESCE(retur.jumlah, 0) - COALESCE(keluar.jumlah, 0)) AS sisa_stok
    FROM _cte_barang_ AS barang
    LEFT JOIN _cte_stok_awal_ AS awal ON awal.id_barang = barang.id_barang
    LEFT JOIN _cte_stok_masuk_ AS masuk ON masuk.id_barang = barang.id_barang
    LEFT JOIN _cte_stok_keluar_ AS keluar ON keluar.id_barang = barang.id_barang
    LEFT JOIN _cte_retur_ AS retur ON retur.id_barang = barang.id_barang
),
_cte_2026_lpb_ AS (
    SELECT l.id_po, ld.id_barang, SUM(ld.qty) AS qty, SUM(ld.harga) AS harga
    FROM inventori_sukapura.simentor_lpb_detail ld
    JOIN inventori_sukapura.simentor_lpb l ON l.id = ld.id_lpb
    WHERE YEAR(l.tgl) = YEAR(CURRENT_DATE())
    GROUP BY l.id_po, ld.id_barang
),
_cte_anom_lpb_ AS (
    SELECT 7.0 AS nomor, 'Jumlah barang LPB melebihi PO' AS keterangan, COUNT(*) AS jumlah
    FROM _cte_2026_lpb_ ld
    JOIN inventori_sukapura.simentor_po p ON p.id = ld.id_po
    JOIN inventori_sukapura.simentor_po_detail pd ON pd.id_po = p.id AND pd.id_barang = ld.id_barang
    WHERE ld.qty > pd.qty
),
_cte_anom_lpb_harga_ AS (
    SELECT 14.0 AS nomor, 'Nilai rupiah LPB tidak sama dengan nilai rupiah OP' AS keterangan, COUNT(*) AS jumlah
    FROM _cte_2026_lpb_ ld
    JOIN inventori_sukapura.simentor_po p ON p.id = ld.id_po
    JOIN inventori_sukapura.simentor_po_detail pd ON pd.id_po = p.id AND pd.id_barang = ld.id_barang
    WHERE ld.harga != pd.harga_setelah_pajak
),
_cte_2026_bppb_ AS (
    SELECT r.id_bpb, rd.id_barang, SUM(rd.qty) AS qty
    FROM inventori_sukapura.simentor_bpb_realisasi_detail rd
    JOIN inventori_sukapura.simentor_bpb_realisasi r ON r.id = rd.id_bpbr
    WHERE YEAR(r.tgl) = YEAR(CURRENT_DATE())
    GROUP BY r.id_bpb, rd.id_barang
),
_cte_anom_bppb_ AS (
    SELECT 13.0 AS nomor, 'Jumlah barang BPPB melebihi BPP' AS keterangan, COUNT(*) AS jumlah
    FROM _cte_2026_bppb_ ld
    JOIN inventori_sukapura.simentor_bpb p ON p.id = ld.id_bpb
    JOIN inventori_sukapura.simentor_bpb_detail pd ON pd.id_bpb = p.id AND pd.id_barang = ld.id_barang
    WHERE ld.qty > pd.qty
)
SELECT 1.0 AS nomor, 'DPB status terambil tapi tidak ada OP' AS keterangan, COUNT(DISTINCT d.id) AS jumlah
FROM inventori_sukapura.simentor_dpb AS d
LEFT JOIN inventori_sukapura.simentor_po AS p ON FIND_IN_SET(d.id, p.id_dpb) > 0
WHERE d.is_terambil = 1 AND p.id IS NULL
UNION ALL
SELECT 2.0 AS nomor, 'DPB status belum terambil tapi ada di OP' AS keterangan, COUNT(DISTINCT d.id) AS jumlah
FROM inventori_sukapura.simentor_dpb AS d
JOIN inventori_sukapura.simentor_po AS p ON FIND_IN_SET(d.id, p.id_dpb) > 0
WHERE d.is_terambil = 0
UNION ALL
SELECT 3.0 AS nomor, 'PO tidak terambil tapi ada di LPB' AS keterangan, COUNT(DISTINCT po.id) AS jumlah
FROM inventori_sukapura.simentor_po po
JOIN inventori_sukapura.simentor_lpb lpb ON po.id = lpb.id_po
WHERE po.is_terambil = 0
UNION ALL
SELECT 4.0 AS nomor, 'PO sudah terambil tapi tidak ada di LPB' AS keterangan, COUNT(DISTINCT po.id) AS jumlah
FROM inventori_sukapura.simentor_po po
LEFT JOIN inventori_sukapura.simentor_lpb lpb ON po.id = lpb.id_po
WHERE po.is_terambil = 1 AND lpb.id_po IS NULL
UNION ALL
SELECT 5.0 AS nomor, 'Salah kode satker pada permintaan barang' AS keterangan, COUNT(*) AS jumlah
FROM inventori_sukapura.simentor_bkp_cabang bkpc
WHERE bkpc.kode_satker IS NULL OR TRIM(bkpc.kode_satker) = ''
UNION ALL
SELECT 6.0 AS nomor, 'Jumlah stok yang minus' AS keterangan, COALESCE(SUM(CASE WHEN sisa_stok < 0 THEN 1 ELSE 0 END), 0) AS jumlah
FROM _cte_main_
UNION ALL
SELECT 8.0 AS nomor, 'Barang di stok tidak ada di master barang' AS keterangan, COUNT(*) AS jumlah
FROM inventori_sukapura.simentor_stok s
LEFT JOIN inventori_sukapura.master_barang r ON s.id_barang = r.id
WHERE r.id IS NULL
UNION ALL
SELECT 9.0 AS nomor, 'BKP status terambil tapi tidak ada BPP' AS keterangan, COUNT(DISTINCT d.id) AS jumlah
FROM inventori_sukapura.simentor_bkp_cabang AS d
LEFT JOIN inventori_sukapura.simentor_bpb AS p ON FIND_IN_SET(d.id, p.id_bkpc) > 0
WHERE d.is_terambil = 1 AND p.id IS NULL
UNION ALL
SELECT 10.0 AS nomor, 'BKP status belum terambil tapi ada di BPP' AS keterangan, COUNT(DISTINCT d.id) AS jumlah
FROM inventori_sukapura.simentor_bkp_cabang AS d
JOIN inventori_sukapura.simentor_bpb AS p ON FIND_IN_SET(d.id, p.id_bkpc) > 0
WHERE d.is_terambil = 0
UNION ALL
SELECT 11.0 AS nomor, 'BPP status terambil tapi tidak ada BPPB' AS keterangan, COUNT(DISTINCT d.id) AS jumlah
FROM inventori_sukapura.simentor_bpb AS d
LEFT JOIN inventori_sukapura.simentor_bpb_realisasi AS p ON FIND_IN_SET(d.id, p.id_bpb) > 0
WHERE d.is_terambil = 1 AND p.id IS NULL
UNION ALL
SELECT 12.0 AS nomor, 'BPP status belum terambil tapi ada di BPPB' AS keterangan, COUNT(DISTINCT d.id) AS jumlah
FROM inventori_sukapura.simentor_bpb AS d
JOIN inventori_sukapura.simentor_bpb_realisasi AS p ON FIND_IN_SET(d.id, p.id_bpb) > 0
WHERE d.is_terambil = 0
UNION ALL
SELECT 15.0 AS nomor, 'Gagal update is_barang_terambil SAMBAR' AS keterangan, COUNT(DISTINCT bkpc.id) AS jumlah
FROM inventori_sukapura.simentor_bkp_cabang bkpc
JOIN inventori_sukapura.calon_pelanggan_temporary cp ON cp.id = bkpc.id_pelanggan
JOIN inventori_sukapura.survey_temporary s ON s.id_calon_pelanggan = cp.id
WHERE bkpc.id_keperluan = 1 AND (s.is_barang_terambil = 0 OR s.is_barang_terambil IS NULL)
UNION ALL
SELECT nomor, keterangan, jumlah FROM _cte_anom_lpb_
UNION ALL
SELECT nomor, keterangan, jumlah FROM _cte_anom_bppb_
UNION ALL
SELECT nomor, keterangan, jumlah FROM _cte_anom_lpb_harga_
ORDER BY nomor ASC
`.trim();

// Metadata tabel, level severity, dan query ringkas sp_simentor_anomali_detail(p_param) untuk tiap nomor SP.
const SP_RULE_META = {
  '1.0': {
    judul: 'DPB Sudah Terambil Tapi Belum Ada OP',
    penjelasan: 'Permintaan barang (DPB) sudah ditandai terambil, namun Order Pembelian (OP) belum dibuat.',
    tabelLabel: 'Daftar Permintaan Barang (simentor_dpb)',
    tingkat: 'sedang',
    detailSql: `SELECT DISTINCT d.nomor AS ref, d.tgl AS tanggal FROM inventori_sukapura.simentor_dpb AS d LEFT JOIN inventori_sukapura.simentor_po AS p ON FIND_IN_SET(d.id, p.id_dpb) > 0 WHERE d.is_terambil = 1 AND p.id IS NULL LIMIT 3`,
  },
  '2.0': {
    judul: 'DPB Belum Terambil Tapi Sudah Ada di OP',
    penjelasan: 'Order Pembelian (OP) sudah dibuat dari DPB ini, namun status DPB masih belum ditandai terambil.',
    tabelLabel: 'Daftar Permintaan Barang (simentor_dpb)',
    tingkat: 'sedang',
    detailSql: `SELECT DISTINCT d.nomor AS ref, d.tgl AS tanggal FROM inventori_sukapura.simentor_dpb AS d JOIN inventori_sukapura.simentor_po AS p ON FIND_IN_SET(d.id, p.id_dpb) > 0 WHERE d.is_terambil = 0 LIMIT 3`,
  },
  '3.0': {
    judul: 'PO Belum Terambil Tapi Sudah Masuk LPB',
    penjelasan: 'Penerimaan barang (LPB) sudah tercatat, namun status PO masih belum ditandai terambil.',
    tabelLabel: 'Order Pembelian (simentor_po)',
    tingkat: 'sedang',
    detailSql: `SELECT DISTINCT po.nomor AS ref, po.tgl AS tanggal FROM inventori_sukapura.simentor_po po JOIN inventori_sukapura.simentor_lpb lpb ON po.id = lpb.id_po WHERE po.is_terambil = 0 LIMIT 3`,
  },
  '4.0': {
    judul: 'PO Sudah Terambil Tapi Belum Ada LPB',
    penjelasan: 'PO sudah berstatus terambil, tetapi Laporan Penerimaan Barang (LPB) belum dibuat.',
    tabelLabel: 'Order Pembelian (simentor_po)',
    tingkat: 'sedang',
    detailSql: `SELECT DISTINCT po.nomor AS ref, po.tgl AS tanggal FROM inventori_sukapura.simentor_po po LEFT JOIN inventori_sukapura.simentor_lpb lpb ON po.id = lpb.id_po WHERE po.is_terambil = 1 AND lpb.id_po IS NULL LIMIT 3`,
  },
  '5.0': {
    judul: 'Kode Satker Permintaan Cabang Kosong',
    penjelasan: 'Ada dokumen BKP cabang yang belum memiliki kode satuan kerja (satker).',
    tabelLabel: 'BKP Cabang (simentor_bkp_cabang)',
    tingkat: 'tinggi',
    detailSql: `SELECT bkpc.nomor AS ref, bkpc.tgl AS tanggal FROM inventori_sukapura.simentor_bkp_cabang bkpc WHERE bkpc.kode_satker IS NULL OR TRIM(bkpc.kode_satker) = '' LIMIT 3`,
  },
  '6.0': {
    judul: 'Saldo Stok Barang Minus',
    penjelasan: 'Sisa stok bernilai negatif (pengeluaran BPB melebihi stok awal ditambah LPB dan retur).',
    tabelLabel: 'Kartu Stok (simentor_stok)',
    tingkat: 'tinggi',
    detailSql: `WITH _cte_barang_ AS (SELECT id AS id_barang, kode, nama FROM inventori_sukapura.master_barang), _cte_stok_awal_ AS (SELECT id_barang, qty AS stok_awal FROM inventori_sukapura.simentor_stok WHERE tahun = YEAR(CURRENT_DATE())), _cte_stok_masuk_ AS (SELECT id_barang, SUM(qty) AS jumlah FROM (SELECT d.id_barang, d.qty FROM inventori_sukapura.simentor_lpb m JOIN inventori_sukapura.simentor_lpb_detail d ON m.id = d.id_lpb WHERE YEAR(m.tgl) = YEAR(CURRENT_DATE()) AND MONTH(m.tgl) <= MONTH(CURRENT_DATE()) UNION ALL SELECT d.id_barang, d.qty FROM inventori_sukapura.simentor_po_gantung m JOIN inventori_sukapura.simentor_po_gantung_detail d ON m.id = d.id_pog WHERE m.is_lpb != 1 AND YEAR(m.tgl) = YEAR(CURRENT_DATE()) AND MONTH(m.tgl) <= MONTH(CURRENT_DATE())) t GROUP BY id_barang), _cte_stok_keluar_ AS (SELECT d.id_barang, SUM(d.qty) AS jumlah FROM inventori_sukapura.simentor_bpb m JOIN inventori_sukapura.simentor_bpb_detail d ON m.id = d.id_bpb WHERE YEAR(m.tgl) = YEAR(CURRENT_DATE()) AND MONTH(m.tgl) <= MONTH(CURRENT_DATE()) GROUP BY d.id_barang), _cte_retur_ AS (SELECT d.id_barang, SUM(d.qty) AS jumlah FROM inventori_sukapura.simentor_retur_detail d JOIN inventori_sukapura.simentor_retur m ON m.id = d.id_retur WHERE YEAR(m.tgl) = YEAR(CURRENT_DATE()) AND MONTH(m.tgl) <= MONTH(CURRENT_DATE()) GROUP BY d.id_barang) SELECT b.kode AS ref, (COALESCE(awal.stok_awal, 0) + COALESCE(masuk.jumlah, 0) + COALESCE(retur.jumlah, 0) - COALESCE(keluar.jumlah, 0)) AS sisa_stok FROM _cte_barang_ b LEFT JOIN _cte_stok_awal_ awal ON awal.id_barang = b.id_barang LEFT JOIN _cte_stok_masuk_ masuk ON masuk.id_barang = b.id_barang LEFT JOIN _cte_stok_keluar_ keluar ON keluar.id_barang = b.id_barang LEFT JOIN _cte_retur_ retur ON retur.id_barang = b.id_barang HAVING sisa_stok < 0 LIMIT 3`,
  },
  '7.0': {
    judul: 'Jumlah Barang LPB Melebihi PO',
    penjelasan: 'Total barang yang diterima di LPB lebih besar daripada jumlah pesanan pada PO.',
    tabelLabel: 'Detail LPB (simentor_lpb_detail)',
    tingkat: 'tinggi',
    detailSql: `WITH _cte_2026_lpb_ AS (SELECT l.id_po, GROUP_CONCAT(DISTINCT l.nomor SEPARATOR ', ') AS no_lpb, ld.id_barang, SUM(ld.qty) AS qty FROM inventori_sukapura.simentor_lpb_detail ld JOIN inventori_sukapura.simentor_lpb l ON l.id = ld.id_lpb WHERE YEAR(l.tgl) = YEAR(CURRENT_DATE()) GROUP BY l.id_po, ld.id_barang) SELECT p.nomor AS ref, ld.no_lpb AS lpb, ld.qty AS qty_lpb, pd.qty AS qty_po FROM _cte_2026_lpb_ ld JOIN inventori_sukapura.simentor_po p ON p.id = ld.id_po JOIN inventori_sukapura.simentor_po_detail pd ON pd.id_po = p.id AND pd.id_barang = ld.id_barang WHERE ld.qty > pd.qty LIMIT 3`,
  },
  '8.0': {
    judul: 'Barang Stok Tidak Ada di Master Barang',
    penjelasan: 'Terdapat data stok yang ID barangnya belum terdaftar di tabel master barang.',
    tabelLabel: 'Kartu Stok (simentor_stok)',
    tingkat: 'tinggi',
    detailSql: `SELECT s.kode_barang AS ref, s.id_barang FROM inventori_sukapura.simentor_stok s LEFT JOIN inventori_sukapura.master_barang r ON s.id_barang = r.id WHERE r.id IS NULL LIMIT 3`,
  },
  '9.0': {
    judul: 'BKP Sudah Terambil Tapi Belum Ada BPP',
    penjelasan: 'Permintaan barang cabang (BKP) berstatus terambil, tetapi dokumen BPP belum dibuat.',
    tabelLabel: 'BKP Cabang (simentor_bkp_cabang)',
    tingkat: 'sedang',
    detailSql: `SELECT DISTINCT d.nomor AS ref, d.tgl AS tanggal FROM inventori_sukapura.simentor_bkp_cabang AS d LEFT JOIN inventori_sukapura.simentor_bpb AS p ON FIND_IN_SET(d.id, p.id_bkpc) > 0 WHERE d.is_terambil = 1 AND p.id IS NULL LIMIT 3`,
  },
  '10.0': {
    judul: 'BKP Belum Terambil Tapi Sudah Ada BPP',
    penjelasan: 'Bukti pengeluaran (BPP) sudah dibuat, namun status BKP cabang masih belum terambil.',
    tabelLabel: 'BKP Cabang (simentor_bkp_cabang)',
    tingkat: 'sedang',
    detailSql: `SELECT DISTINCT d.nomor AS ref, d.tgl AS tanggal FROM inventori_sukapura.simentor_bkp_cabang AS d JOIN inventori_sukapura.simentor_bpb AS p ON FIND_IN_SET(d.id, p.id_bkpc) > 0 WHERE d.is_terambil = 0 LIMIT 3`,
  },
  '11.0': {
    judul: 'BPP Sudah Terambil Tapi Belum Ada BPPB',
    penjelasan: 'BPP berstatus terambil, namun dokumen realisasi barang keluar (BPPB) belum dibuat.',
    tabelLabel: 'Bukti Pengeluaran (simentor_bpb)',
    tingkat: 'sedang',
    detailSql: `SELECT DISTINCT d.nomor AS ref, d.tgl AS tanggal FROM inventori_sukapura.simentor_bpb AS d LEFT JOIN inventori_sukapura.simentor_bpb_realisasi AS p ON FIND_IN_SET(d.id, p.id_bpb) > 0 WHERE d.is_terambil = 1 AND p.id IS NULL LIMIT 3`,
  },
  '12.0': {
    judul: 'BPP Belum Terambil Tapi Sudah Ada BPPB',
    penjelasan: 'Realisasi pengeluaran (BPPB) sudah tercatat, tetapi status BPP masih belum terambil.',
    tabelLabel: 'Bukti Pengeluaran (simentor_bpb)',
    tingkat: 'sedang',
    detailSql: `SELECT DISTINCT d.nomor AS ref, d.tgl AS tanggal FROM inventori_sukapura.simentor_bpb AS d JOIN inventori_sukapura.simentor_bpb_realisasi AS p ON FIND_IN_SET(d.id, p.id_bpb) > 0 WHERE d.is_terambil = 0 LIMIT 3`,
  },
  '13.0': {
    judul: 'Jumlah Realisasi BPPB Melebihi BPP',
    penjelasan: 'Total barang yang dikeluarkan di BPPB melebihi jumlah permintaan pada dokumen BPP.',
    tabelLabel: 'Realisasi BPPB (simentor_bpb_realisasi_detail)',
    tingkat: 'tinggi',
    detailSql: `WITH _cte_2026_bppb_ AS (SELECT r.id_bpb, GROUP_CONCAT(DISTINCT r.nomor SEPARATOR ', ') AS no_bppb, rd.id_barang, SUM(rd.qty) AS qty FROM inventori_sukapura.simentor_bpb_realisasi_detail rd JOIN inventori_sukapura.simentor_bpb_realisasi r ON r.id = rd.id_bpbr WHERE YEAR(r.tgl) = YEAR(CURRENT_DATE()) GROUP BY r.id_bpb, rd.id_barang) SELECT p.nomor AS ref, ld.no_bppb AS bppb, ld.qty AS qty_bppb, pd.qty AS qty_bpp FROM _cte_2026_bppb_ ld JOIN inventori_sukapura.simentor_bpb p ON p.id = ld.id_bpb JOIN inventori_sukapura.simentor_bpb_detail pd ON pd.id_bpb = p.id AND pd.id_barang = ld.id_barang WHERE ld.qty > pd.qty LIMIT 3`,
  },
  '14.0': {
    judul: 'Nilai Rupiah LPB Berbeda dengan OP',
    penjelasan: 'Nominal rupiah penerimaan LPB tidak sama dengan harga setelah pajak pada Order Pembelian.',
    tabelLabel: 'Detail LPB (simentor_lpb_detail)',
    tingkat: 'tinggi',
    detailSql: `WITH _cte_2026_lpb_harga_ AS (SELECT l.id_po, GROUP_CONCAT(DISTINCT l.nomor SEPARATOR ', ') AS no_lpb, ld.id_barang, SUM(ld.harga) AS harga FROM inventori_sukapura.simentor_lpb_detail ld JOIN inventori_sukapura.simentor_lpb l ON l.id = ld.id_lpb WHERE YEAR(l.tgl) = YEAR(CURRENT_DATE()) GROUP BY l.id_po, ld.id_barang) SELECT p.nomor AS ref, ld.no_lpb AS lpb, ld.id_barang FROM _cte_2026_lpb_harga_ ld JOIN inventori_sukapura.simentor_po p ON p.id = ld.id_po JOIN inventori_sukapura.simentor_po_detail pd ON pd.id_po = p.id AND pd.id_barang = ld.id_barang WHERE ld.harga != pd.harga_setelah_pajak LIMIT 3`,
  },
  '15.0': {
    judul: 'Status Barang Terambil SAMBAR Belum Update',
    penjelasan: 'Pengambilan barang sambungan baru (SAMBAR) sudah tercatat di BKP, namun status survey belum ter-update.',
    tabelLabel: 'SAMBAR & BKP (simentor_bkp_cabang)',
    tingkat: 'tinggi',
    detailSql: `SELECT DISTINCT bkpc.nomor AS ref, bkpc.kode_satker, bkpc.tgl AS tanggal FROM inventori_sukapura.simentor_bkp_cabang bkpc JOIN inventori_sukapura.calon_pelanggan_temporary cp ON cp.id = bkpc.id_pelanggan JOIN inventori_sukapura.survey_temporary s ON s.id_calon_pelanggan = cp.id WHERE bkpc.id_keperluan = 1 AND (s.is_barang_terambil = 0 OR s.is_barang_terambil IS NULL) LIMIT 3`,
  },
};

function normNomor(raw) {
  const n = Number(raw);
  return Number.isFinite(n) ? n.toFixed(1) : String(raw || '').trim();
}

/** Konversi read-only SP cek_anomali(vtahun) di database akuntansi agar lolos query-tool db-mcp-gate tanpa CALL. */
export function buildAkuntansiCekAnomaliSql(tahun) {
  const y = Number.isFinite(Number(tahun)) ? Math.trunc(Number(tahun)) : 2026;
  const date1 = `'${y}-01-01'`;
  return `SELECT kategori, nama, jml FROM (
SELECT 'PERSEDIAAN' AS kategori, 'Sisa stok tidak sama dengan jumlah keluar' AS nama, COUNT(*) AS jml
FROM stok_barang_fifo s
LEFT JOIN (SELECT id_barang_fifo, SUM(jml_keluar) AS jml_keluar FROM stok_barang_fifo_keluar GROUP BY id_barang_fifo) k ON k.id_barang_fifo = s.id
WHERE s.tahun = ${y} AND (s.jumlah_barang - s.sisa_stok) <> COALESCE(k.jml_keluar, 0)
UNION ALL
SELECT 'PERSEDIAAN' AS kategori, 'Terdapat Jurnal JPBIK yang barangnya tidak masuk' AS nama, COUNT(*) AS jml
FROM mjournal m LEFT JOIN stok_barang_fifo_keluar s ON m.mjo_id = s.mjo_id
WHERE m.jt_id = 5 AND m.mjo_yperiod >= ${y} AND s.mjo_id IS NULL
UNION ALL
SELECT 'PERSEDIAAN' AS kategori, 'Data stok FIFO minus' AS nama, COUNT(*) AS jml
FROM stok_barang_fifo WHERE sisa_stok < 0
UNION ALL
SELECT 'PERSEDIAAN' AS kategori, 'Selisih Jurnal JPBIK & hitung per item barang tidak sesuai' AS nama, COUNT(*) AS jml
FROM (
  SELECT d.acc_code, d.djo_credit, t2.jumlah
  FROM (
    SELECT t1.mjo_id, t1.kode_perkiraan, SUM(t1.nominal) AS jumlah
    FROM (
      SELECT fk.mjo_id, mk.acc_code AS kode_perkiraan,
        CAST(fk.harga_fifo AS DECIMAL(18,2)) * CAST(fk.jml_keluar AS DECIMAL(18,4)) AS nominal
      FROM inventori_sukapura.master_barang r
      INNER JOIN inventori_sukapura.master_kategori mk ON r.id_kategori = mk.id
      JOIN stok_barang_fifo s ON s.id_barang = r.id
      JOIN stok_barang_fifo_keluar fk ON fk.id_barang_fifo = s.id
      JOIN mjournal m ON m.mjo_id = fk.mjo_id AND m.jt_id = 5
      WHERE m.mjo_date >= ${date1}
    ) t1
    GROUP BY t1.mjo_id, t1.kode_perkiraan
  ) t2
  JOIN djournal d ON d.mjo_id = t2.mjo_id AND d.acc_code = t2.kode_perkiraan AND d.jt_id = 5
  WHERE CAST(d.djo_credit AS DECIMAL(18,2)) <> CAST(t2.jumlah AS DECIMAL(18,2))
) t3
UNION ALL
SELECT 'PERSEDIAAN' AS kategori, 'BPB Jurnal masuk tetapi barang tidak ada' AS nama, COUNT(*) AS jml
FROM mjournal m LEFT JOIN stok_barang_fifo sb ON sb.mjo_id = m.mjo_id
WHERE m.jt_id = 6 AND m.is_persediaan = 1 AND sb.mjo_id IS NULL AND m.mjo_yperiod = YEAR(${date1})
UNION ALL
SELECT 'AKTIVA' AS kategori, 'Nilai aktiva dan jurnal berbeda' AS nama, COUNT(*) AS jml
FROM (SELECT a.mjo_id, SUM(a.harga_total) AS total_aktiva FROM aktiva_data a WHERE YEAR(a.tgl_perolehan) = YEAR(${date1}) GROUP BY a.mjo_id) t1
INNER JOIN (SELECT m.mjo_id, SUM(d.djo_debit) AS total_jurnal FROM mjournal m INNER JOIN djournal d ON d.mjo_id = m.mjo_id AND d.acc_code LIKE '31%' WHERE m.mjo_yperiod = YEAR(${date1}) AND m.jt_id IN (1,5,6) GROUP BY m.mjo_id) t2 ON t2.mjo_id = t1.mjo_id
WHERE (FLOOR(t1.total_aktiva / 10.0) * 10) <> (FLOOR(t2.total_jurnal / 10.0) * 10)
UNION ALL
SELECT 'AKTIVA' AS kategori, 'Ada acc_code yang tidak terdaftar di mapping tarif aktiva' AS nama, COUNT(*) AS jml
FROM (
  SELECT t1.acc_code FROM aktiva_temp_jurnal_susut t1
  LEFT JOIN aktiva_mapping_penyusutan_akun t2 ON t1.acc_code = t2.kode_aktiva
  WHERE t2.kode_aktiva IS NULL AND t1.susut_bulan_ini > 0
  GROUP BY t1.acc_code
) t_acc
UNION ALL
SELECT 'JURNAL' AS kategori, 'Data periode jurnal mjournal & djournal berbeda' AS nama, COUNT(*) AS jml
FROM mjournal m INNER JOIN djournal d ON m.mjo_id = d.mjo_id WHERE m.mjo_mperiod <> d.djo_mperiod
UNION ALL
SELECT 'JURNAL' AS kategori, 'Ada kelompok akun belum terdaftar di format arus kas tidak langsung' AS nama, COUNT(*) AS jml
FROM (
  SELECT LEFT(djournal.acc_code, 5) AS acc_code FROM djournal
  WHERE LEFT(acc_code, 5) IN (
    SELECT m.acc_code FROM masteraccount_kelompok m
    LEFT JOIN format_lap_aruskas f ON f.kode_perkiraan = m.acc_code
    WHERE f.kode_perkiraan IS NULL AND LEFT(m.acc_code, 1) < 8
  ) AND djo_yperiod = YEAR(${date1})
  GROUP BY LEFT(djournal.acc_code, 5)
) t_all
UNION ALL
SELECT 'JURNAL' AS kategori, 'Ada kode satker hilang dari saldo awal' AS nama, COUNT(*) AS jml
FROM (
  SELECT DISTINCT c.kode_satker FROM closedaccount c
  LEFT JOIN master_satker o ON c.kode_satker = o.kode_satker
  WHERE o.kode_satker IS NULL AND c.yperiod >= YEAR(${date1})
) t_satker
UNION ALL
SELECT 'JURNAL' AS kategori, 'Ada kode satker jurnal tidak terdaftar di master satker' AS nama, COUNT(*) AS jml
FROM djournal d
LEFT JOIN (SELECT kode_satker FROM master_satker GROUP BY kode_satker) v ON v.kode_satker = d.kode_satker
WHERE d.djo_yperiod = YEAR(${date1}) AND d.kode_satker IS NOT NULL AND v.kode_satker IS NULL
UNION ALL
SELECT 'JURNAL' AS kategori, 'Sudah bayar tetapi is_verify_voucher = 0' AS nama, COUNT(*) AS jml
FROM mjournal WHERE is_verify_voucher = 0 AND mjo_paymentdate IS NOT NULL AND jt_id = 1 AND mjo_yperiod = YEAR(${date1})
UNION ALL
SELECT 'JURNAL' AS kategori, 'Ada jbk_id di voucher tidak sesuai dengan mjo_id JBK' AS nama, COUNT(*) AS jml
FROM mjournal m LEFT JOIN mjournal m2 ON m.mjo_jbkid = m2.mjo_id AND m2.jt_id = 4
WHERE m2.mjo_id IS NULL AND m.mjo_paymentdate IS NOT NULL AND m.mjo_yperiod >= YEAR(${date1}) AND m.jt_id = 1
UNION ALL
SELECT 'JURNAL' AS kategori, 'Ada nilai debit & kredit jurnal tidak sama' AS nama, COUNT(*) AS jml
FROM (SELECT mjo_id, SUM(djo_debit) AS debit, SUM(djo_credit) AS kredit FROM djournal GROUP BY mjo_id) t
WHERE debit <> kredit
) cek_anomali_rekap
ORDER BY jml DESC`;
}

function getAkuntansiDetailSql(judul, tahun) {
  const y = Number.isFinite(Number(tahun)) ? Math.trunc(Number(tahun)) : 2026;
  const date1 = `'${y}-01-01'`;
  const map = {
    'Sisa stok tidak sama dengan jumlah keluar': `SELECT CONCAT('FIFO#', s.id, ' (brg:', s.id_barang, ')') AS ref, (s.jumlah_barang - s.sisa_stok) AS selisih FROM stok_barang_fifo s LEFT JOIN (SELECT id_barang_fifo, SUM(jml_keluar) AS jml_keluar FROM stok_barang_fifo_keluar GROUP BY id_barang_fifo) k ON k.id_barang_fifo = s.id WHERE s.tahun = ${y} AND (s.jumlah_barang - s.sisa_stok) <> COALESCE(k.jml_keluar, 0) LIMIT 3`,
    'Terdapat Jurnal JPBIK yang barangnya tidak masuk': `SELECT COALESCE(NULLIF(m.mjo_number, ''), CONCAT('MJO#', m.mjo_id)) AS ref, m.mjo_date AS tanggal FROM mjournal m LEFT JOIN stok_barang_fifo_keluar s ON m.mjo_id = s.mjo_id WHERE m.jt_id = 5 AND m.mjo_yperiod >= ${y} AND s.mjo_id IS NULL LIMIT 3`,
    'Data stok FIFO minus': `SELECT CONCAT('FIFO#', id, ' (brg:', id_barang, ')') AS ref, sisa_stok FROM stok_barang_fifo WHERE sisa_stok < 0 LIMIT 3`,
    'BPB Jurnal masuk tetapi barang tidak ada': `SELECT COALESCE(NULLIF(m.mjo_number, ''), CONCAT('MJO#', m.mjo_id)) AS ref, m.mjo_date AS tanggal FROM mjournal m LEFT JOIN stok_barang_fifo sb ON sb.mjo_id = m.mjo_id WHERE m.jt_id = 6 AND m.is_persediaan = 1 AND sb.mjo_id IS NULL AND m.mjo_yperiod = YEAR(${date1}) LIMIT 3`,
    'Ada acc_code yang tidak terdaftar di mapping tarif aktiva': `SELECT t1.acc_code AS ref, MAX(t1.susut_bulan_ini) AS susut FROM aktiva_temp_jurnal_susut t1 LEFT JOIN aktiva_mapping_penyusutan_akun t2 ON t1.acc_code = t2.kode_aktiva WHERE t2.kode_aktiva IS NULL AND t1.susut_bulan_ini > 0 GROUP BY t1.acc_code LIMIT 3`,
    'Data periode jurnal mjournal & djournal berbeda': `SELECT DISTINCT COALESCE(NULLIF(m.mjo_number, ''), CONCAT('MJO#', m.mjo_id)) AS ref, m.mjo_mperiod AS periode FROM mjournal m INNER JOIN djournal d ON m.mjo_id = d.mjo_id WHERE m.mjo_mperiod <> d.djo_mperiod LIMIT 3`,
    'Ada kelompok akun belum terdaftar di format arus kas tidak langsung': `SELECT LEFT(d.acc_code, 5) AS ref, COUNT(*) AS jml_baris FROM djournal d WHERE LEFT(d.acc_code, 5) IN (SELECT m.acc_code FROM masteraccount_kelompok m LEFT JOIN format_lap_aruskas f ON f.kode_perkiraan = m.acc_code WHERE f.kode_perkiraan IS NULL AND LEFT(m.acc_code, 1) < 8) AND d.djo_yperiod = YEAR(${date1}) GROUP BY LEFT(d.acc_code, 5) LIMIT 3`,
    'Ada kode satker hilang dari saldo awal': `SELECT DISTINCT c.kode_satker AS ref, c.yperiod AS tahun FROM closedaccount c LEFT JOIN master_satker o ON c.kode_satker = o.kode_satker WHERE o.kode_satker IS NULL AND c.yperiod >= YEAR(${date1}) LIMIT 3`,
    'Sudah bayar tetapi is_verify_voucher = 0': `SELECT COALESCE(NULLIF(mjo_number, ''), CONCAT('MJO#', mjo_id)) AS ref, mjo_paymentdate AS tgl_bayar FROM mjournal WHERE is_verify_voucher = 0 AND mjo_paymentdate IS NOT NULL AND jt_id = 1 AND mjo_yperiod = YEAR(${date1}) LIMIT 3`,
    'Ada nilai debit & kredit jurnal tidak sama': `SELECT CONCAT('MJO#', t.mjo_id) AS ref, (t.debit - t.kredit) AS selisih FROM (SELECT mjo_id, SUM(djo_debit) AS debit, SUM(djo_credit) AS kredit FROM djournal GROUP BY mjo_id) t WHERE t.debit <> t.kredit LIMIT 3`,
  };
  return map[judul] || null;
}

/** Jalankan audit anomali read-only per aplikasi ('inventori' | 'akuntansi') melalui HTTP MCP Server. */
export async function runRealMcpAudit(env = process.env, appKey = 'inventori') {
  if (appKey === 'akuntansi') {
    const ak = getAkuntansiMcpEnv(env);
    if (!ak.url || !ak.token) {
      return {
        ok: false,
        liveSources: [],
        errors: ['Konfigurasi MCP_AKUNTANSI_URL / MCP_AKUNTANSI_TOKEN di .env belum diisi.'],
        reason: 'Konfigurasi MCP Akuntansi (.env MCP_AKUNTANSI_URL / MCP_AKUNTANSI_TOKEN) belum diisi.',
        pdam: 'PDAM Tirta Sukapura',
        appKey: 'akuntansi',
        details: [],
        totalCount: 0,
      };
    }
    const queryTool = (env.MCP_AKUNTANSI_QUERY_TOOL || `query_${ak.database}`).trim();
    if (!ak.anomaliSp) {
      return {
        ok: false,
        liveSources: [],
        errors: ['SP / query audit anomali Akuntansi (MCP_AKUNTANSI_ANOMALI_SP) belum disetel di .env.'],
        reason: 'SP audit anomali Akuntansi belum disetel (MCP_AKUNTANSI_ANOMALI_SP).',
        pdam: 'PDAM Tirta Sukapura',
        appKey: 'akuntansi',
        details: [],
        totalCount: 0,
      };
    }
    try {
      const wibYear = Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric' }).format(new Date())) || new Date().getFullYear();
      const spNorm = ak.anomaliSp.replace(/\(\s*\)\s*$/, '').trim().toLowerCase();
      const isBuiltinCekAnomali = spNorm === 'cek_anomali';
      const sql = /^(SELECT|WITH)\b/i.test(ak.anomaliSp)
        ? ak.anomaliSp
        : isBuiltinCekAnomali
          ? buildAkuntansiCekAnomaliSql(wibYear)
          : `CALL ${ak.anomaliSp}()`;
      const raw = await callHttpMcp(ak.url, ak.token, queryTool, { query: sql, mask_pii: true });
      const rows = parseTabularMcp(raw);
      const getRowCount = (r) => Number(r.jml ?? r.jumlah ?? r.count ?? 0);
      const positive = rows.filter((r) => getRowCount(r) > 0);
      const totalCount = positive.reduce((s, r) => s + getRowCount(r), 0);
      const liveSources = [`${ak.anomaliSp}@${ak.database}`];
      let details;
      if (positive.length === 0) {
        details = [{
          judul: 'Database Akuntansi Aman — Tidak Ada Anomali',
          rincian: `Audit ${ak.anomaliSp} (${ak.database}) pada ${rows.length} pengecekan dalam kondisi normal.`,
          tabel: `Audit 09:00 · ${ak.database}`,
          jumlah: 0,
          tingkat: 'sedang',
        }];
      } else {
        details = [];
        for (const r of positive) {
          const jml = getRowCount(r);
          const judul = String(r.nama || r.judul || r.jenis || r.keterangan || 'Temuan Anomali Akuntansi').trim();
          const kategori = String(r.kategori || '').trim();
          let sampleNote = '';
          if (isBuiltinCekAnomali) {
            const detailSql = getAkuntansiDetailSql(judul, wibYear);
            if (detailSql) {
              try {
                const rawDetail = await callHttpMcp(ak.url, ak.token, queryTool, { query: detailSql, mask_pii: true });
                const sampleRows = parseTabularMcp(rawDetail);
                const refs = sampleRows.map((d) => d.ref || Object.values(d)[0]).filter(Boolean);
                if (refs.length) sampleNote = ` Contoh nomor/kode: ${refs.join(', ')}.`;
              } catch {
                /* detail opsional; rekap utama tetap valid */
              }
            }
          }
          details.push({
            judul,
            rincian: String(r.rincian || r.keterangan || `Ditemukan ${jml} data${kategori ? ` (${kategori})` : ''} perlu diperiksa.`) + sampleNote,
            tabel: String(r.tabel || (kategori ? `${kategori} · ${ak.anomaliSp}` : ak.anomaliSp)),
            jumlah: jml,
            tingkat: jml >= 5 ? 'tinggi' : 'sedang',
          });
        }
        if (details.some((d) => d.rincian.includes('Contoh nomor/kode:'))) {
          liveSources.push(`${ak.anomaliSp}_detail`);
        }
      }
      return {
        ok: true,
        liveSources,
        errors: [],
        pdam: 'PDAM Tirta Sukapura',
        appKey: 'akuntansi',
        totalCount,
        details,
        reason: null,
      };
    } catch (e) {
      const msg = `HTTP MCP Akuntansi: ${e instanceof Error ? e.message : String(e)}`;
      return {
        ok: false,
        liveSources: [],
        errors: [msg],
        pdam: 'PDAM Tirta Sukapura',
        appKey: 'akuntansi',
        totalCount: 0,
        details: [],
        reason: msg,
      };
    }
  }

  const { url, token, database } = getHttpMcpEnv(env);
  if (!url || !token) {
    return {
      ok: false,
      liveSources: [],
      reason: 'Konfigurasi MCP_HTTP_URL / MCP_HTTP_TOKEN di .env belum diisi.',
      details: [],
      totalCount: 0,
    };
  }

  const queryTool = (env.MCP_HTTP_QUERY_TOOL || `query_${database}`).trim();
  const liveSources = [];
  const details = [];
  const errors = [];
  let totalCount = 0;

  try {
    const rawRekap = await callHttpMcp(url, token, queryTool, { query: SP_ANOMALI_REKAP_SQL, mask_pii: true });
    const rows = parseTabularMcp(rawRekap);
    if (!rows.length) throw new Error('sp_simentor_anomali tidak mengembalikan baris hasil.');

    liveSources.push(`sp_simentor_anomali@${database}`);
    const positiveRows = rows.filter((r) => Number(r.jumlah || 0) > 0);
    totalCount = positiveRows.reduce((s, r) => s + Number(r.jumlah || 0), 0);

    if (positiveRows.length === 0) {
      details.push({
        judul: 'Database Aman — Tidak Ada Anomali',
        rincian: `Seluruh ${rows.length} pengecekan transaksi & stok (DPB, PO, LPB, BKP, BPP, BPPB, Stok, SAMBAR) dalam kondisi normal.`,
        tabel: `Audit 09:00 · ${database}`,
        jumlah: 0,
        tingkat: 'sedang',
      });
    } else {
      for (const row of positiveRows) {
        const nomor = normNomor(row.nomor);
        const count = Number(row.jumlah || 0);
        const meta = SP_RULE_META[nomor] ?? {
          judul: row.keterangan || 'Temuan Anomali',
          penjelasan: `Ditemukan ${count} data yang perlu diperiksa.`,
          tabelLabel: 'sp_simentor_anomali',
          tingkat: 'sedang',
          detailSql: null,
        };
        let sampleNote = '';
        if (meta.detailSql) {
          try {
            const rawDetail = await callHttpMcp(url, token, queryTool, { query: meta.detailSql, mask_pii: true });
            const sampleRows = parseTabularMcp(rawDetail);
            if (sampleRows.length > 0) {
              const refs = sampleRows.map((d) => d.ref || d.id_barang || Object.values(d)[0]).filter(Boolean);
              if (refs.length) sampleNote = ` Contoh nomor/kode: ${refs.join(', ')}.`;
            }
          } catch {
            /* detail opsional; rekap utama tetap valid */
          }
        }
        details.push({
          judul: meta.judul || row.keterangan || 'Temuan Anomali',
          rincian: `${meta.penjelasan}${sampleNote}`,
          tabel: meta.tabelLabel,
          jumlah: count,
          tingkat: count >= 5 || meta.tingkat === 'tinggi' ? 'tinggi' : 'sedang',
        });
      }
      if (details.some((d) => d.rincian.includes('Contoh nomor/kode:'))) {
        liveSources.push('sp_simentor_anomali_detail');
      }
    }
  } catch (e) {
    errors.push(`HTTP MCP: ${e instanceof Error ? e.message : String(e)}`);
  }

  return {
    ok: liveSources.length > 0,
    liveSources,
    errors,
    pdam: 'PDAM Tirta Sukapura',
    appKey: 'inventori',
    totalCount,
    details,
    reason: errors.length ? errors.join('; ') : null,
  };
}
