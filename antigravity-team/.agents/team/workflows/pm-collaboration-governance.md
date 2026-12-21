# Tata Kelola Kolaborasi & Manajemen Proyek (PM Collaboration Governance)

Dokumen ini memuat panduan operasional komprehensif bagi **Project Manager (PM)** dan seluruh tim pengembang untuk menjalankan manajemen proyek modern yang transparan, terukur, dan berbasis hasil (*outcome-driven*). Dokumen ini mengintegrasikan struktur papan **Kanban 10 Kolom**, upacara Agile terstandarisasi, serta kerangka metrik telemetri kesehatan proyek.

---

## 1. Struktur Papan Kanban 10 Kolom (The 10-Column Kanban Board)

Untuk memastikan visibilitas absolut tanpa titik buta (*blind spots*), seluruh tiket pekerjaan mengalir melalui 10 kolom Kanban yang merefleksikan gerbang kualitas SDLC 7 tahap:

```
┌─────────────┬─────────────┬─────────────┬─────────────┬─────────────┐
│ 1. BACKLOG  │ 2. BA       │ 3. ARCH     │ 4. IN DEV   │ 5. CODE     │
│             │ REFINEMENT  │ DESIGN      │             │ REVIEW      │
├─────────────┼─────────────┼─────────────┼─────────────┼─────────────┤
│ 6. QA       │ 7. PLAY-    │ 8. PM       │ 9. TECH     │ 10. PRODUC- │
│ TESTING     │ WRIGHT E2E  │ MANUAL UAT  │ DOCS        │ TION (DONE) │
└─────────────┴─────────────┴─────────────┴─────────────┴─────────────┘
```

### Rincian Kolom, Batasan WIP, dan Kriteria Transisi:

| Kolom # | Nama Kolom | Peran Penanggung Jawab | Batas WIP (*Work In Progress*) | Kriteria Masuk (*Entry Criteria*) | Kriteria Keluar (*Exit Criteria*) |
| :---: | :--- | :--- | :---: | :--- | :--- |
| **1** | **Backlog** | Project Manager (PM) | Unlimited | Inisiatif baru atau ide fitur diajukan oleh pemangku kepentingan. | *Feature Brief* dibuat dan diserahkan ke Technical BA (H1). |
| **2** | **BA Refinement** | Technical BA | 3 Tiket | *Feature Brief* diterima; jadwal wawancara PM tersedia. | PRD lengkap, User Stories Gherkin, WBS siap, ditandatangani PM (H2). |
| **3** | **Arch Design** | System & DB Architect | 2 Tiket | PRD disetujui; batasan NFRs terdefinisi. | SDD C4, DDL SQL valid, OpenAPI 3.0 valid, dan ADR disahkan (H3). |
| **4** | **In Dev** | Programmer | 3 Tiket per Dev | Desain arsitektur, DDL, dan OpenAPI tervalidasi. | TDD Red-Green selesai, unit test coverage >=80%, PR dibuka (H4). |
| **5** | **Code Review** | Peer Dev / Architect | 2 Tiket per Reviewer | PR dibuka; pipeline CI dasar (lint/PHPStan) lulus. | Minimal 1 persetujuan review; zero conversation unresolved. |
| **6** | **QA Testing** | QA / Tester | 3 Tiket | Terdeploy di Staging; smoke test developer berhasil. | 100% tes fungsional & API lulus; izin PM untuk Playwright diajukan. |
| **7** | **Playwright E2E** | QA / Tester | 1 Tiket aktif | Konfirmasi izin resmi diperoleh dari PM. | Seluruh skenario E2E lulus; **100% bersih konsol (0 error, 0 warning)** (H5). |
| **8** | **PM Manual UAT** | Project Manager (PM) | 2 Tiket | QA Sign-Off Certificate terbit; kredensial uji siap. | **Skenario B**: Lolos verifikasi browser tanpa koreksi; modul dicatat di `DOCUMENTATION_REGISTRY.md`. Jika dokumen ditunda PM, langsung beralih ke Kolom 10 (Akselerasi). |
| **9** | **Tech Docs** | Technical Writer | 2 Tiket | Perintah eksplisit dari PM untuk menyusun dokumen modul tertentu. | Manual Guide, SDD Lengkap, Release Notes selesai, status di Registry diubah `COMPLETED` (H7). |
| **10**| **Production** | PM & DevOps | Unlimited | UAT lolos & modul tercatat di Registry; keputusan Go-Release disahkan PM. | Sistem live di produksi, smoke test lolos, observasi 60m stabil. |

---

## 2. Upacara Agile Terstandarisasi (Agile Ceremonies)

Untuk meminimalkan waktu rapat yang tidak produktif (*meeting fatigue*) sekaligus mempertahankan sinkronisasi tingkat tinggi, tim menerapkan 5 upacara terstruktur:

---

### 2.1 Daily Standup (Format Asynchronous Harian)
- **Frekuensi**: Setiap hari kerja (paling lambat pukul 09.30 WIB).
- **Format**: Tertulis pada kanal komunikasi tim (*Chat Channel* atau *Board Comment*).
- **Template Laporan Harian**:
  ```markdown
  ### Daily Standup — [Nama Anggota] ([Peran]) — [Tanggal]
  - **Kemarin Selesai**:
    - [Nomor Tiket]: [Ringkasan hasil kerja konkret & link commit/PR]
  - **Fokus Hari Ini**:
    - [Nomor Tiket]: [Aktivitas spesifik yang akan diselesaikan hari ini]
  - **Hambatan / Blocker**:
    - [Tidak ada] ATAU [Jelaskan hambatan, pihak yang dibutuhkan, dan eskalasi ke PM]
  - **Status Gerbang Handover**:
    - [Sedang mengerjakan H3 / Menunggu H5, dsb.]
  ```

---

### 2.2 Sesi Refinement & Perencanaan Backlog (Backlog Grooming & Sprint Planning)
- **Frekuensi**: Dua mingguan (atau tiap awal sprint), durasi maksimal 45–60 menit.
- **Peserta**: PM, Technical BA, Architect, Lead Programmer, QA Lead.
- **Agenda Utama**:
  1. PM memaparkan prioritas bisnis untuk sprint mendatang.
  2. Technical BA mempresentasikan PRD yang telah siap (*DoR fulfilled*).
  3. Architect dan Lead Programmer meninjau kelayakan teknis dan memberikan estimasi kompleksitas (Story Points).
  4. Menetapkan target komitmen sprint (*Sprint Goal*).

---

### 2.3 Sesi Triase Cacat (Bug Triage Meeting)
- **Frekuensi**: Dua kali seminggu (Selasa & Kamis) atau *on-demand* saat ada P0/P1, durasi 30 menit.
- **Peserta**: PM, QA Lead, Programmer Lead.
- **Agenda Utama**:
  1. Meninjau seluruh tiket cacat yang baru dilaporkan (`NEW`).
  2. Mengonfirmasi tingkat keparahan (*Severity*) P0, P1, P2, atau P3.
  3. Mengalokasikan kapasitas perbaikan langsung kepada pemrogram yang relevan.
  4. Menentukan tindakan terhadap cacat P2: apakah wajib diperbaiki sebelum rilis atau ditunda (*deferred*) atas izin PM.

---

### 2.4 Tinjauan Arsitektur & Rekayasa (Architecture & Code Review Sync)
- **Frekuensi**: Mingguan (Jumat siang) atau *ad-hoc*, durasi 45 menit.
- **Peserta**: Architect, Programmer, Technical BA.
- **Agenda Utama**:
  1. Meninjau usulan Architectural Decision Records (ADRs) baru.
  2. Mengevaluasi performa query PHQL dan efisiensi skema indeks database.
  3. Membahas *technical debt* dan pembaruan dependensi framework/library.

---

### 2.5 Demo Sprint & Retrospektif (Sprint Demo & Retrospective)
- **Frekuensi**: Akhir setiap sprint, durasi 45–60 menit.
- **Peserta**: Seluruh anggota tim (PM, BA, Architect, Programmer, QA, Tech Writer).
- **Agenda Utama**:
  1. **Demo Fitur (20 menit)**: Menunjukkan fitur live yang telah terdeploy di Staging/Produksi.
  2. **Retrospektif Tim (30 menit)**:
     - *What went well?* (Hal-hal positif yang perlu dipertahankan).
     - *What went wrong / caused friction?* (Kendala proses, bottleneck serah terima).
     - *Action Items*: Maksimal 3 komitmen perbaikan terukur dengan penanggung jawab tunggal untuk sprint berikutnya.

---

## 3. Telemetri Kesehatan Proyek & Metrik Kinerja PM (Health Telemetry & Metrics)

Project Manager memantau kesehatan proyek menggunakan metrik operasional berbasis data (*data-driven telemetry*):

### 3.1 Metrik Kecepatan & Alur Kerja (Flow & Velocity Metrics)
1. **Lead Time**: Waktu total yang dibutuhkan sejak inisiasi ide (*Backlog*) hingga rilis produksi (*Done*). Target: < 10 hari kerja per fitur standar.
2. **Cycle Time**: Waktu aktif sejak tugas mulai dikoding (`In Dev`) hingga lolos PM UAT (`PM Manual UAT`). Target: < 4 hari kerja.
3. **WIP Constraint Compliance**: Memastikan tidak ada kolom Kanban yang melebihi batas WIP untuk mencegah penumpukan pekerjaan setengah jadi (*inventory waste*).

### 3.2 Metrik Kualitas & Keandalan (Quality & Reliability Metrics)
1. **Defect Escape Rate (DER)**: Persentase cacat yang lolos dari pengujian QA dan baru ditemukan oleh PM pada tahap UAT atau pengguna di produksi:
   $$\text{DER} = \frac{\text{Jumlah Cacat Ditemukan di UAT/Prod}}{\text{Total Cacat Ditemukan (QA + UAT + Prod)}} \times 100\%$$
   *Target: < 5% (Ideal: 0% untuk P0/P1)*.
2. **Playwright Console Cleanliness**: Persentase eksekusi E2E yang menghasilkan 0 warning dan 0 error pada konsol browser. *Target: 100%*.
3. **Unit Test Coverage**: Persentase cakupan baris kode logika pada ekosistem Phalcon oleh PHPUnit. *Target: >= 80%*.
4. **Mean Time to Resolve (MTTR)**: Rata-rata waktu perbaikan untuk cacat P0 (< 4 jam) dan P1 (< 8 jam).

### 3.3 Matriks Penilaian Kesehatan Sprint (Sprint Health Scorecard)

| Indikator Kesehatan | Status Hijau (Sehat) | Status Kuning (Waspada) | Status Merah (Kritis) |
| :--- | :--- | :--- | :--- |
| **Cacat Terbuka P0 (Blocker)** | 0 Tiket | 0 Tiket (namun ada SLA mendekati batas) | >= 1 Tiket terbuka > 4 jam |
| **Cacat Terbuka P1 (Critical)** | 0 Tiket | 1 Tiket dalam penanganan aktif | >= 2 Tiket atau lewat SLA 8 jam |
| **Kebersihan Konsol Playwright** | 100% Nol Warning & Error | Ada warning sementara di branch dev | Warning/Error muncul di Staging |
| **Cakupan Uji PHPUnit** | >= 80% | 75% - 79% | < 75% (PR langsung diblokir) |
| **Bottleneck Serah Terima** | Semua Handover lolos dalam SLA | 1 Handover tertunda > 1 hari | >= 2 Handover macet bersamaan |

---

## 4. Protokol Eskalasi Risiko & Hambatan (Risk & Blocker Escalation Protocol)

Jika sebuah pekerjaan terhambat atau risiko teknis teridentifikasi, anggota tim wajib mengaktifkan matriks eskalasi:

```mermaid
flowchart LR
    LV1["Level 1: Identifikasi Hambatan\n(Anggota Tim Laporkan via Standup / Chat)"] -->|"Tidak selesai dalam 2 jam"| LV2
    LV2["Level 2: Intervensi Lead Teknis\n(Architect / Dev Lead / QA Lead)"] -->|"Tidak selesai dalam 4 jam"| LV3
    LV3["Level 3: Eskalasi ke PM\n(PM Evaluasi Descope / Re-assign / Spike)"] -->|"Kritis untuk Jadwal Rilis"| LV4
    LV4["Level 4: Penyesuaian Eksekutif\n(Negosiasi Scope / Jadwal dengan Stakeholder)"]
```

### Pedoman Eskalasi ke PM:
1. Setiap tiket yang terhambat wajib diberi label `status:blocked` disertai komentar yang menjelaskan:
   - Apa yang menghambat?
   - Siapa atau apa yang ditunggu?
   - Dampak terhadap jadwal serah terima.
2. PM berkewajiban mengintervensi tiket berlabel `status:blocked` dalam waktu maksimal **1 jam kerja**.
