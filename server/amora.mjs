/** Adapter koneksi ke Aplikasi Amora (single source of truth untuk task & kiriman WhatsApp). */
export function getAmoraStatus(env = process.env) {
  const baseUrl = (env.AMORA_BASE_URL || '').trim().replace(/\/+$/, '');
  const hasToken = Boolean((env.AMORA_API_TOKEN || '').trim());
  const hasCreds = Boolean((env.AMORA_USERNAME || '').trim() && (env.AMORA_PASSWORD || '').trim());
  return {
    configured: Boolean(baseUrl && (hasToken || hasCreds)),
    baseUrl,
    hasAuth: hasToken || hasCreds,
    webhookEnabled: true,
  };
}

const VALID_KINDS = new Set(['request', 'bug', 'error']);

export function normalizeWebhookPayload(body = {}) {
  const kind = VALID_KINDS.has(String(body.kind).toLowerCase()) ? String(body.kind).toLowerCase() : 'bug';
  const appKey = 'inventori';
  const source = body.source === 'amora' ? 'amora' : 'whatsapp_amora';
  return {
    externalId: body.externalId ? String(body.externalId) : undefined,
    source,
    pdam: String(body.pdam || 'PDAM Tirta Sukapura'),
    appKey,
    kind,
    title: String(body.title || body.description || 'Permintaan maintenance dari Amora'),
    reporter: String(body.reporter || (source === 'whatsapp_amora' ? 'WA → Amora Webhook' : 'Aplikasi Amora')),
    requiresDbWrite: Boolean(body.requiresDbWrite),
  };
}

/** Tarik daftar task aktif dari Amora jika AMORA_BASE_URL & akun sudah diisi di `.env`. */
export async function syncAmoraTasks(env = process.env) {
  const st = getAmoraStatus(env);
  if (!st.configured) {
    return {
      ok: false,
      configured: false,
      tasks: [],
      reason: 'AMORA_BASE_URL atau kredensial Amora di .env belum diisi.',
    };
  }

  let token = (env.AMORA_API_TOKEN || '').trim();
  if (!token && env.AMORA_USERNAME && env.AMORA_PASSWORD) {
    const loginPath = env.AMORA_LOGIN_PATH || '/api/auth/login';
    const loginRes = await fetch(`${st.baseUrl}${loginPath}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: env.AMORA_USERNAME, password: env.AMORA_PASSWORD }),
    });
    if (!loginRes.ok) {
      throw new Error(`Login Amora gagal (${loginRes.status})`);
    }
    const loginJson = await loginRes.json();
    token = loginJson.token || loginJson.accessToken || loginJson.data?.token || '';
  }

  const tasksPath = env.AMORA_TASKS_PATH || '/api/tasks';
  const res = await fetch(`${st.baseUrl}${tasksPath}`, {
    headers: token ? { Authorization: `Bearer ${token}`, Accept: 'application/json' } : { Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`Gagal mengambil task Amora (${res.status})`);
  const json = await res.json();
  const list = Array.isArray(json) ? json : Array.isArray(json?.data) ? json.data : Array.isArray(json?.tasks) ? json.tasks : [];
  return {
    ok: true,
    configured: true,
    tasks: list.map(normalizeWebhookPayload),
  };
}
