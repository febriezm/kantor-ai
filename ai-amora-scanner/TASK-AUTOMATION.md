# Task API & Automation — Dokumentasi Lengkap

Target: `task-api.erpsystempdam.com` (backend AMORA / ATG System)
Metode akses: **HTTP murni + Bearer JWT** — tanpa browser, tanpa captcha
Sumber token: login sekali (§ RECAPTCHA-BYPASS.md), lalu `auth.json` di VPS
Tanggal scan: 2026-12-18, mesin `ramdani@icarusflyhigher`
Akun: `945` — Ramdani Pratama Saepudin, user id `676`, `role_level: 4` (staff)

---

## 0. TL;DR — semua yang ditanyakan, sudah diuji

| Kemampuan | Bisa? | Bukti |
|---|---|---|
| Scan task saya (16 card) | ✅ | `GET /tasks/board?mine=true` → 200, 53 KB |
| Lihat detail 1 task | ✅ | `GET /tasks/{id}` → 200, 684 B–… |
| Pindah kolom `todo → in_progress → todo` | ✅ | `PATCH /tasks/{id}/status` 200, revert 200 |
| Ubah deskripsi (HTML) | ✅ | `PATCH /tasks/{id}` 200 |
| Tambah checklist | ✅ | `POST /tasks/{id}/checklists` **201** (id 8771) |
| Centang checklist | ✅ | `PATCH .../checklists/{cid}/toggle` 200 |
| Hapus checklist | ✅ | `DELETE .../checklists/{cid}` 200 |
| Baca activity | ✅ | `GET /tasks/{id}/activities` 200, 11.7 KB |
| Komentar (chat) | ✅ | `POST /tasks/{id}/comments` **201** (id 2127) |
| Komentar + attachment | ✅ | multipart `files[]` → 201, attachment id 1249 |
| Download dokumen/lampiran | ✅ | `GET /tasks/attachments/{aid}/download` 200, `text/plain`, 28 B |
| Lihat lampiran yang sudah ada | ✅ | card 3635, `pasted-20261214-095439.png` 209 KB |
| Hapus komentar / checklist | ✅ | `DELETE …` 200 |
| Toggle watcher | ✅ | `POST .../watchers/toggle` → `active:true`, balik `false` |
| Edit task milik orang lain | ⚠️ | dibatasi flag `can_edit` / `can_interact` per card |
| Upload gambar ke editor deskripsi | ❓ | endpoint ada (`POST /files/editor/upload`), belum diuji |

Semua aksi tulis diuji **pada card 2349 milik user sendiri, lalu dikembalikan** (status → `todo`, checklist & komentar dihapus, watcher off). Activity log tetap mencatat jejaknya — lihat §7.

---

## 1. Auth

```
Authorization: Bearer <JWT>
Accept: application/json
Origin: https://task.erpsystempdam.com
```

- Token = `localStorage.token` hasil login, RS256, TTL **720 jam (30 hari)**.
- Tanpa header → 401.
- Tidak ada CSRF token, tidak ada cookie sesi.

```python
import json, os, requests
tok = json.load(open(os.path.expanduser("~/auth.json")))["token"]
H = {"Authorization": f"Bearer {tok}", "Accept": "application/json",
     "Origin": "https://task.erpsystempdam.com",
     "Referer": "https://task.erpsystempdam.com/kanban"}
B = "https://task-api.erpsystempdam.com"
```

Helper minimal:

```python
def api(method, path, **kw):
    r = requests.request(method, B + path, headers=H, timeout=30, **kw)
    r.raise_for_status()
    return r.json()
```

---

## 2. Task saya (snapshot 2026-12-18)

Total **16 card**: `todo 3 · in_progress 2 · review 7 · done 4`. Semua priority `Medium`.

### 2.1 To Do

| ID | Judul | Client | Due | Checklist | Komentar |
|---|---|---|---|---|---|
| 2349 | Review dan Set ENV | Tirta Jaya Mandiri (SKA) | 2026-11-09 | 4/17 | 1 |
| 2485 | Penarikan penghapusan aset yg langsung menjadi JU | Tirta Asasta (DPK) | 2026-12-04 | 0/0 | 0 |
| 2212 | Buat neraca yg ada anggaran nya | Tirta Lihou (SML) | 2026-11-23 | 0/2 | 0 |

### 2.2 In Progress

| ID | Judul | Client | Due | Checklist | Komentar |
|---|---|---|---|---|---|
| 3463 | Catatan Akuntansi Sukapura VISIT 02-03/12/2026 | Tirta Sukapura (TSK) | — | 30/31 | 1 |
| 2779 | Update PHP 8.4.27 Manual | Pdam Global | 2026-11-10 | 3/4 | 1 |

### 2.3 Review / QA

| ID | Judul | Client | Review status | Checklist |
|---|---|---|---|---|
| 3302 | Penyesuaian integrasi aset dan akuntansi | Tirta Sukapura (TSK) | — | 3/3 |
| 3243 | buat fitur sinkron atas koreksi op | Tirta Asasta (DPK) | — | 2/2 |
| 3532 | Implement sso my.tirtapatriot.co.id | Tirta Patriot (BKS) | — | 7/7 |
| 3318 | Buat import data kehadiran absen untuk di KPI | Tirto Negoro (SRG) | **pending** | 0/0 |
| 1980 | Penyempurnaan Aset SL seperti tarum | Tirto Negoro (SRG) | **pending** | 0/0 |
| 2112 | Testing Server Dev | Tirta Asasta (DPK) | — | 11/11 |
| 3430 | Catatan Manajemen Aset Sukapura Tasik VISIT 02-03/12/2026 | Tirta Sukapura (TSK) | — | 3/3 |

### 2.4 Done

| ID | Judul | Client | Review status | Checklist |
|---|---|---|---|---|
| 1917 | API/Info Pembatalan dan notif jurnal yg dibatalkan BK dan Sambar | Tirta Asasta (DPK) | — | 5/5 verified |
| 3635 | URGENT buatkan lap penerimaan barang | Tirta Patriot (BKS) | **verified** | 0/0 |
| 3608 | Master acount status | Tirta Sukapura (TSK) | **verified** | 0/0 |
| 3568 | KPI Re Coding oleh tim… | Tirto Negoro (SRG) | — | 1/1 |

Query yang dipakai:

```python
board = api("GET", "/tasks/board", params={"mine": "true"})["data"]
```

---

## 3. Alur status & review

### 3.1 Papan kanban (4 kolom)

```mermaid
stateDiagram-v2
  [*] --> todo: createTask POST /tasks/board
  todo --> in_progress: PATCH /tasks/{id}/status
  in_progress --> review: PATCH /tasks/{id}/status
  review --> done: PATCH /tasks/{id}/status
  review --> in_progress: PATCH (return)
  done --> in_progress: PATCH (reopen)
  todo --> done: PATCH (langsung, diizinkan server)
```

Nilai status valid (dari bundle): `todo`, `in_progress`, `review`, `done`.
Label UI: `To Do`, `In Progress`, `Review / QA`, `Done`.

### 3.2 Efek samping transisi

- `PATCH /tasks/{id}/status` mengembalikan `board_position` baru; server bisa `renumbered: true` (posisi kartu dihitung ulang).
- Kirim `status: "done"` → server mengisi `done_at`; klien juga mengirim `done_at` (ISO now) — keduanya diterima.
- `client_id` opsional ikut dikirim untuk menghitung posisi.
- Ada 3 kolom waktu selesai di detail: `dev_done_at`, `lead_done_at`, `mgmt_done_at` — dipakai untuk alur multi-peran (dev → lead → mgmt).
- `description_done` = catatan penutup terpisah (HTML), bukan deskripsi utama.

### 3.3 Review mekanisme terpisah (card review)

Selain kolom `review`, ada review formal per card:

| Field | Arti |
|---|---|
| `review_enabled` | card ikut alur review |
| `card_review_enabled` | review aktif untuk card ini |
| `card_review_status` | `null` / `pending` / `verified` / `rejected` |
| `card_review_reason` | alasan bila rejected |
| `review_round` | iterasi review (0, 1, 2, …) |
| `can_review` | user berhak menekan tombol review |

Endpoint (dari bundle, belum dieksekusi):

```
POST /tasks/{id}/review/card      body: { decision, reason? }
POST /tasks/{id}/review/return    body: { reason }
PATCH /tasks/{id}/checklists/{cid}/review   body: { status: verified|rejected, note? }
POST /tasks/{id}/checklists/verify-all
```

Status per-checklist juga dilacak: `checklist_summary = {total, done, verified, rejected}`. Contoh card 1917: `5/5 verified`.

---

## 4. Referensi API — Task

Base: `https://task-api.erpsystempdam.com`

### 4.1 Baca

| Method | Path | Keterangan |
|---|---|---|
| GET | `/tasks/board?mine=true` | semua card saya + metadata lengkap |
| GET | `/tasks/board` | seluruh board (filter: `search`, `due_to`, `sprint_ids`, dll) |
| GET | `/tasks/{id}` | detail 1 card (termasuk `checklist_items`, `task_comments`) |
| GET | `/tasks/{id}/activities` | riwayat aktivitas (terbaru dulu) |
| GET | `/tasks/{id}/comments` | komentar (sama dengan `task_comments` di detail) |
| GET | `/tasks/board/sprints` | daftar sprint/epic |
| GET | `/tasks/board/sprints/{id}/summary` | ringkasan sprint |
| GET | `/tasks/board/archive?search=&page=&mine=` | card terarsip |
| GET | `/tasks/board/focus` | daftar fokus harian |
| GET | `/tasks/board/holidays` | hari libur |
| GET | `/tasks/categories` | kategori (BE/FE/DB/SRVR/ADM) |
| GET | `/references/user?type=task\|sprint\|kanban-member` | daftar user untuk assignee |
| GET | `/references/client-product` | client + produk |

### 4.2 Tulis

| Method | Path | Body |
|---|---|---|
| POST | `/tasks/board` | `{title, description, sprint_id, client_id, product_id, priority, planned_date, …}` |
| PATCH | `/tasks/{id}` | field parsial, mis. `{description}` |
| PATCH | `/tasks/{id}/status` | `{status, client_id?}` |
| DELETE | `/tasks/{id}` | — |
| POST | `/tasks/{id}/checklists` | `{title, tagged_user_id?}` |
| PATCH | `/tasks/{id}/checklists/{cid}` | `{note}` atau `{tagged_user_id}` |
| PATCH | `/tasks/{id}/checklists/{cid}/toggle` | `{is_done: bool}` |
| PUT | `/tasks/{id}/checklists/reorder` | `{items: [...]}` |
| DELETE | `/tasks/{id}/checklists/{cid}` | — |
| PATCH | `/tasks/{id}/checklists/{cid}/review` | `{status: "verified"\|"rejected", note?}` |
| POST | `/tasks/{id}/checklists/verify-all` | — |
| POST | `/tasks/{id}/comments` | **multipart**: `comment_text`, `mentioned_user_ids` (JSON string), `reply_to_id`, `files[]` |
| PATCH | `/tasks/{id}/comments/{cid}` | multipart, sama + `remove_attachment_ids` (JSON) |
| DELETE | `/tasks/{id}/comments/{cid}` | — |
| POST | `/tasks/{id}/assignees/toggle` | `{user_id}` |
| POST | `/tasks/{id}/watchers/toggle` | `{user_id}` |
| POST | `/tasks/{id}/categories/toggle` | `{category_id}` |
| PATCH | `/tasks/{id}/epic` | `{sprint_id}` |
| POST | `/tasks/{id}/review/card` | `{decision, reason?}` |
| POST | `/tasks/{id}/review/return` | `{reason}` |

Catatan: `PATCH /tasks/{id}` menerima HTML deskripsi apa adanya (editor TipTap). Simpan nilai lama sebelum menimpa — tidak ada versioning.

### 4.3 Sprints / attachments sprint

```
GET    /tasks/board/sprints
POST   /tasks/board/sprints
PATCH  /tasks/board/sprints/{id}
DELETE /tasks/board/sprints/{id}
POST   /tasks/board/sprints/{id}/members        {user_id}
DELETE /tasks/board/sprints/{id}/members/{uid}
POST   /tasks/board/sprints/{id}/attachments    multipart files[]
DELETE /tasks/board/sprints/{id}/attachments/{aid}
GET    /tasks/board/sprints/attachments/{aid}/download   (blob)
```

### 4.4 Lampiran task

```
GET /tasks/attachments/{aid}/download        → binary (blob)
```

Lampiran **tidak** menempel langsung ke task; menempel ke **komentar**. Di detail task muncul sebagai `task_comments[].task_attachments[]`:

```json
{
  "id": "1217",
  "comment_id": "2080",
  "file_name": "pasted-20261214-095439.png",
  "file_path": "resources/uploads/tasks/3635/1797216881485-pasted-20261214-095439.png",
  "mime_type": "image/png",
  "file_size": "209665",
  "created_at": "2026-12-14T02:54:42.000Z"
}
```

Gambar yang di-paste ke **deskripsi** memakai endpoint editor:

```
POST /files/editor/upload   multipart: file=<binary>
→ { url | file_url }
```

Belum diuji (berisiko meninggalkan file orphan).

---

## 5. Referensi API — Notifikasi

| Method | Path | Keterangan |
|---|---|---|
| GET | `/notifications?page=1&page_size=20` | daftar notifikasi |
| GET | `/notifications/unread-count` | `{unread_count: int}` |
| POST | `/notifications/{id}/read` | tandai satu sudah dibaca |
| POST | `/notifications/read-all` | tandai semua |
| GET | `/summary/menu-badges` | badge angka per menu |

Bentuk item:

```json
{
  "id": 9813,
  "recipient_id": 676,
  "actor_id": null,
  "actor_name": null,
  "task_id": 3302,
  "task_title": "Penyesuaian integrasi aset dan akuntansi",
  "type": "deadline",
  "sentence": "This card is due today",
  "is_read": true,
  "created_at": "2026-12-18T01:00:00.000Z"
}
```

Tipe yang teramati: `deadline`. Generator notifikasi berjalan harian (`created_at` selalu `01:00:00Z` = 08:00 WIB).

---

## 6. Contoh kode siap pakai

### 6.1 Ambil semua task saya + checklist progress

```python
cards = api("GET", "/tasks/board", params={"mine": "true"})["data"]
for c in cards:
    s = c["checklist_summary"]
    print(f'{c["id"]:>5} {c["status"]:<12} {s["done"]}/{s["total"]:<3} {c["title"][:60]}')
```

### 6.2 Pindahkan card ke kolom lain

```python
def set_status(cid, status, client_id=None):
    body = {"status": status}
    if client_id:
        body["client_id"] = client_id
    return api("PATCH", f"/tasks/{cid}/status", json=body)

set_status(2349, "in_progress")
set_status(2349, "review")
set_status(2349, "done")        # server isi done_at
```

### 6.3 Ubah deskripsi

```python
old = api("GET", "/tasks/2349")["data"]["description"]
api("PATCH", "/tasks/2349", json={"description": old + "<p>Catatan tambahan</p>"})
```

### 6.4 Checklist

```python
item = api("POST", "/tasks/2349/checklists", json={"title": "jalankan migrasi"})["data"]
api("PATCH", f"/tasks/2349/checklists/{item['id']}/toggle", json={"is_done": True})
api("PATCH", f"/tasks/2349/checklists/{item['id']}", json={"note": "selesai 12:40"})
api("DELETE", f"/tasks/2349/checklists/{item['id']}")
```

### 6.5 Komentar + attachment

```python
import io
r = requests.post(
    B + "/tasks/2349/comments",
    headers=H,
    files={
        "comment_text": (None, "Sudah saya kerjakan, cek lampiran"),
        "mentioned_user_ids": (None, "[728, 722]"),      # JSON string
        "reply_to_id": (None, "1499"),                    # opsional
        "files": ("hasil.txt", io.BytesIO(b"output\n"), "text/plain"),
    },
    timeout=30,
)
comment_id = r.json()["data"]["id"]
att_id = r.json()["data"]["attachments"][0]["id"]
```

### 6.6 Download lampiran

```python
r = requests.get(B + f"/tasks/attachments/{att_id}/download", headers=H, timeout=30)
open("hasil.txt", "wb").write(r.content)
```

### 6.7 Activity

```python
acts = api("GET", "/tasks/2349/activities")["data"]
for a in acts[:10]:
    print(a["created_at"], a["action"], "|", a["description"])
```

### 6.8 Notifikasi

```python
d = api("GET", "/notifications", params={"page": 1, "page_size": 20})["data"]
for n in d["items"]:
    print(n["is_read"], n["type"], n["sentence"], "→ task", n["task_id"])
```

---

## 7. Activity log — jenis aksi yang tercatat

Dari bundle + observasi langsung, `action` yang muncul:

| action | arti |
|---|---|
| `created` | card dibuat (menyebut kolom awal) |
| `status_changed` | pindah kolom |
| `deadline_changed` | ubah due date |
| `member_added` / `member_removed` | assignee |
| `watcher_added` / `watcher_removed` | watcher |
| `comment_added` / `comment_deleted` | komentar |
| `checklist_checked` / `checklist_unchecked` | centang |
| `checklist_noted` | catatan pada item |
| `checklist_tagged` / `checklist_untagged` | tag user ke item |
| `checklist_verified` / `checklist_rejected` / `checklist_unverified` | review item |
| `review_returned` | card dikembalikan dari review |

Sampel nyata setelah uji tulis (§0):

```
watcher_removed  | stopped watching this card
watcher_added    | started watching this card
comment_deleted  | deleted a comment
comment_added    | added a comment
checklist_deleted| deleted checklist item "tmp-automation-check"
checklist_checked| completed checklist item "tmp-automation-check"
```

Implikasi otomasi: **setiap aksi tulis terlihat tim**. Tidak ada mode silent. Kalau bot mengerjakan card, jejaknya lengkap di activity dan notifikasi.

---

## 8. Flag izin per card

Board endpoint mengirim flag yang harus dihormati sebelum menulis:

| Flag | Arti |
|---|---|
| `can_edit` | boleh ubah field card |
| `can_interact` | boleh komentar/checklist |
| `can_remove_assignees` | boleh lepas assignee |
| `can_review` | boleh review card |
| `is_my_task` | card ini milik user |
| `is_watching` | user sedang watch |
| `card_review_enabled` | ikut alur review formal |

Contoh: card yang bukan milikmu bisa tetap punya `can_interact: true` (boleh komentar) tetapi `can_edit: false`.

Data user yang relevan untuk payload:

```
user utama : 676  (945 / Ramdani Pratama Saepudin)
ditemukan  : 728  (Mahesa Panji Kanigara — assigned_by, creator)
722 (Redam Laksana Mulya), 682 (Fayzal), 680 (Hari), 714 (Dicky), 699 (Fajar)
```

---

## 9. Blueprint otomasi "kerjakan task"

Status yang bergerak: `todo → in_progress → review → done`.

```mermaid
flowchart LR
  A[GET /tasks/board?mine=true] --> B[filter status todo]
  B --> C[GET /tasks/id detail + activities]
  C --> D[PATCH status in_progress]
  D --> E[kerja: checklist toggle, komentar, upload]
  E --> F[PATCH status review]
  F --> G{reviewer verify?}
  G -- verified --> H[PATCH status done]
  G -- rejected --> E
```

Langkah konkret untuk worker otomatis:

1. Ambil kandidat: `GET /tasks/board?mine=true`, filter `status == "todo"` dan `can_edit`.
2. Baca konteks: `GET /tasks/{id}` → `description` (HTML), `checklist_items`, `task_comments` + lampiran; `GET /tasks/{id}/activities` untuk riwayat.
3. Tandai mulai: `PATCH /tasks/{id}/status {"status":"in_progress"}`.
4. Kerjakan item: loop `checklist_items`, `PATCH .../toggle` satu per satu setelah aksi nyata selesai (jangan borong di awal).
5. Lampirkan bukti: `POST /tasks/{id}/comments` multipart — teks status + file hasil.
6. Naik review: `PATCH /tasks/{id}/status {"status":"review"}`.
7. Tunggu `card_review_status == "verified"` (poll `GET /tasks/{id}` atau notifikasi), baru `done`.

Aturan aman:

- Selalu `GET` detail sebelum `PATCH`; deskripsi bisa berubah dari sisi web.
- Satu item checklist per request; `verify-all` hanya kalau semua memang selesai.
- Simpan `board_position` hasil response kalau memindah card berurutan — urutan visual memakai `board_position` menaik.
- Idempotensi: sebelum menambah komentar, cari komentar bot sebelumnya (`comment_text` unik) untuk menghindari spam saat retry.

---

## 10. Gotchas hasil pengujian

1. **`/tasks/{id}/checklists` GET = 404.** Checklist hanya ada di dalam detail (`checklist_items`). POST/PATCH/DELETE tetap bekerja.
2. **`/tasks/{id}/attachments` GET = 404.** Attachment hanya lewat komentar; download via `/tasks/attachments/{aid}/download`.
3. **`/tasks/{id}/watchers` GET = 404**, tapi `POST /watchers/toggle` 200.
4. **`/notifications` (halaman web) = 404.** Halaman web tidak ada; API tetap jalan. Notifikasi tampil sebagai dropdown di header.
5. **Komentar adalah multipart, bukan JSON.** Pakai `files=` di requests walau tidak mengirim file.
6. **`mentioned_user_ids` harus JSON string** (`"[728,722]"`), bukan array multipart.
7. **Status done mengisi `done_at`** — kalau kirim ulang status done, timestamp bisa berubah.
8. **`board_position` bisa direnumber** server; jangan asumsikan nilai lama tetap.
9. **Semua aksi tulis masuk activity** — otomasi tidak bisa stealth.
10. **Token 30 hari** — kalau 401, refresh lewat login Xvfb (lihat RECAPTCHA-BYPASS.md §4).

---

## 11. Script di VPS (`ramdani@icarusflyhigher`)

| File | Fungsi |
|---|---|
| `~/scan_kanban.py` | dump board + sprint + kategori + notifikasi → `~/kanban_dump.json` |
| `~/task_detail.py` | detail + activities + comments 1 card |
| `~/write_test.py` | uji tulis lengkap (status, checklist, komentar, watcher) + revert |
| `~/attach_test.py` | uji upload + download attachment |
| `~/my_tasks.py` | ringkasan 16 card dengan progres checklist |
| `~/grep_api.py` / `~/grep_usage.py` | ekstrak endpoint dari bundle Next.js |
| `~/tasks_client.js` | dump chunk client API (sumber path & payload) |

Jalankan:

```bash
ssh ramdani@icarusflyhigher '~/venv-rc/bin/python ~/my_tasks.py'
ssh ramdani@icarusflyhigher '~/venv-rc/bin/python ~/scan_kanban.py'
```

Dump lengkap: `/home/ramdani/kanban_dump.json`.

---

## 12. Bukti mentah (potongan response)

### Checklist add (201)

```json
{"code":201,"message":"Checklist berhasil ditambahkan",
 "data":{"id":8771,"task_id":2349,"title":"tmp-automation-check","is_done":false,"position":17,
         "tagged_user_id":null,"done_by":null,"done_at":null}}
```

### Status change (200)

```json
{"code":200,"message":"Status task berhasil diupdate",
 "data":{"id":2349,"status":"in_progress","board_position":-19328,"renumbered":false}}
```

### Komentar + file (201)

```json
{"code":201,"message":"Komentar dan lampiran berhasil disimpan",
 "data":{"id":2128,"task_id":2349,"comment_text":"attachment probe - auto delete",
         "created_at":"2026-12-18T02:51:17.000Z",
         "attachments":[{"id":1249,"file_name":"probe.txt",
                         "file_path":"resources/uploads/tasks/2349/1797562276852-probe.txt",
                         "mime_type":"text/plain","file_size":28}]}}
```

### Download (200)

```
GET /tasks/attachments/1249/download
200  bytes: 28  content-type: text/plain; charset=UTF-8
body: b'automation attachment probe\n'
```

### Detail task (200, card 2349)

```json
{"id":"2349","title":"Review dan Set ENV","description":"<p>Review kode branch <code>feat/upgrade-php</code>...",
 "status":"todo","priority":"Medium","sprint_id":"584","planned_date":"2026-11-09T00:00:00.000Z",
 "assigned_to":"728","created_by":"728","dev_done_at":null,"lead_done_at":null,"mgmt_done_at":null,
 "checklist_items":[…17 item…],"task_comments":[…1 komentar…]}
```

---

## 13. Checklist verifikasi ulang (2 menit)

```bash
# 1. token masih hidup?
ssh ramdani@icarusflyhigher '~/venv-rc/bin/python -c "
import json,os,requests
t=json.load(open(os.path.expanduser(\"~/auth.json\")))[\"token\"]
r=requests.get(\"https://task-api.erpsystempdam.com/notifications/unread-count\",
  headers={\"Authorization\":f\"Bearer {t}\"},timeout=20)
print(r.status_code, r.text)"

# 2. board
ssh ramdani@icarusflyhigher '~/venv-rc/bin/python ~/my_tasks.py | head -5'
```
