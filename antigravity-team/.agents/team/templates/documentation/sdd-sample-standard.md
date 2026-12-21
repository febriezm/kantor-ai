<!-- ========================================================================== -->
<!-- STANDAR DOKUMEN TEKNIS RESMI (A4, MARGIN KIRI 4CM, ATAS/KANAN/BAWAH 3CM) -->
<!-- PALET WARNA: SLATE DARK (#0F172A), DEEP SAPPHIRE (#1E3A8A), CYAN (#0284C7) -->
<!-- ========================================================================== -->

# SOFTWARE DESIGN DOCUMENT (SDD)
## APLIKASI DASHBOARD MANAGEMENT AURORA

---

```
┌────────────────────────────────────────────────────────────────────────┐
│  PERUMDA AIR MINUM TIRTA PATRIOT                                       │
│  KOTA BEKASI — JAWA BARAT                                              │
│                                                                        │
│  ────────────────────────────────────────────────────────────────────  │
│                                                                        │
│                                                                        │
│  SOFTWARE DESIGN DOCUMENT                                              │
│  Aplikasi Dashboard Management Aurora                                  │
│                                                                        │
│  "Dokumen Perancangan Arsitektur, Alur Data, dan Spesifikasi Komponen   │
│   Sistem Monitoring Eksekutif Terpadu"                                 │
│                                                                        │
│                                                                        │
│  INFORMASI DOKUMEN:                                                    │
│  ┌───────────────────────┬──────────────────────────────────────────┐  │
│  │ Nama Dokumen          │ Software Design Document (SDD)           │  │
│  │ Sistem Aplikasi       │ Dashboard Management Aurora              │  │
│  │ Versi Dokumen         │ 1.0 (Rilis Resmi)                        │  │
│  │ Tanggal Terbit        │ November 2026                            │  │
│  └───────────────────────┴──────────────────────────────────────────┘  │
│                                                                        │
│  Perumda Air Minum Tirta Patriot                 Kota Bekasi • 2026    │
└────────────────────────────────────────────────────────────────────────┘
```

---

## LEMBAR KONTROL DOKUMEN

### Riwayat Revisi
| Versi | Tanggal | Disusun Oleh | Ringkasan Perubahan |
| :---: | :---: | :--- | :--- |
| `1.0.0` | 05-11-2026 | Technical Documentation Team | Rilis Resmi Pertama SDD Aplikasi Dashboard Management Aurora |

### Lembar Pengesahan (Sign-Off Matrix)
| Peran Tim | Nama Lengkap | Jabatan | Tanggal | Status Verifikasi |
| :--- | :--- | :--- | :---: | :---: |
| **System Architect** | [Nama Architect] | System & DB Architect Lead | 05-11-2026 | **APPROVED** |
| **Lead Programmer** | [Nama Programmer] | Backend Software Engineer | 05-11-2026 | **APPROVED** |
| **QA Lead** | [Nama Tester] | Quality Assurance Lead | 05-11-2026 | **APPROVED** |
| **Technical Writer** | [Nama Writer] | Technical Documentation Lead | 05-11-2026 | **APPROVED** |
| **Project Manager** | [Nama PM / Anda] | Project Manager / Owner | 05-11-2026 | **SIGNED-OFF** |

---

## DAFTAR ISI
- [1 PENDAHULUAN](#1-pendahuluan)
  - [1.1 Tujuan Dokumen](#11-tujuan-dokumen)
  - [1.2 Ruang Lingkup Sistem](#12-ruang-lingkup-sistem)
  - [1.3 Matriks Kebutuhan Fungsional & Non-Fungsional](#13-matriks-kebutuhan-fungsional--non-fungsional)
- [2 ARSITEKTUR SISTEM](#2-arsitektur-sistem)
  - [2.1 Alur Kerja Sistem (Tabel 3-Kolom Granular)](#21-alur-kerja-sistem)
  - [2.2 Use Case Diagram](#22-use-case-diagram)
  - [2.3 Spesifikasi Runtime Teknis](#23-spesifikasi-runtime-teknis)
  - [2.4 Arsitektur Integrasi Aplikasi](#24-arsitektur-integrasi-aplikasi)
- [3 DESAIN RINCI KOMPONEN (POLA 6-PILAR)](#3-desain-rinci-komponen-pola-6-pilar)
  - [3.1 Komponen: Modul Billing](#31-komponen-modul-billing)
- [4 ANTARMUKA SISTEM (UI SPECIFICATIONS)](#4-antarmuka-sistem-ui-specifications)
  - [4.1 Tata Letak & Anotasi Panel Billing](#41-tata-letak--anotasi-panel-billing)

---

<!-- Running Header Breadcrumb: Aurora ❯ Bab 1: Pendahuluan -->
# 1 PENDAHULUAN

### 1.1 Tujuan Dokumen
Dokumen Software Design Document (SDD) ini disusun sebagai dokumen rekayasa formal dan acuan definitif (*single source of truth*) dalam pengembangan **Aplikasi Dashboard Management Aurora**.
Dokumen ini ditujukan kepada:
1. **Tim Pengembang (Software Engineers)**: Menjadi cetak biru implementasi controller, model PHQL, service, dan antarmuka frontend Next.js.
2. **Tim Penguji (Quality Assurance)**: Menjadi dasar perumusan skenario pengujian fungsional, pengujian beban, dan skrip Playwright (*clean console*).
3. **Project Manager**: Memastikan seluruh ruang lingkup dan batasan arsitektur selaras dengan kebutuhan strategis manajemen.
4. **Tim Audit & Infrastruktur**: Memenuhi kepatuhan tata kelola TI, backup, keamanan data, dan pemeliharaan jangka panjang.

### 1.2 Ruang Lingkup Sistem
Aplikasi Dashboard Management Aurora merupakan sistem dashboard analitik berbasis web yang bersifat **pemantauan terpusat (Read-Only Monitoring)** tanpa manipulasi data transaksional langsung. Sistem ini mengonsolidasi data operasional dari 9 sistem sumber eksisting (Billing, Bacameter, Pengaduan, Kepelangganan, Akuntansi, Anggaran, Aset, Kepegawaian, dan Inventory).

### 1.3 Matriks Kebutuhan Fungsional & Non-Fungsional

#### Kebutuhan Fungsional (Sample Inti)
| No | Modul | Kebutuhan Fungsional | Kriteria Keberhasilan |
| :---: | :--- | :--- | :--- |
| **FR-01** | Autentikasi | Autentikasi terpusat via SSO Portal Perumda Tirta Patriot | Token JWT valid dan penentuan hak akses RBAC per menu |
| **FR-02** | Billing | Penyajian akumulasi penerimaan air, non-air, DRD, dan efisiensi zona | Agregasi data realtime dengan refresh otomatis 5 menit |
| **FR-03** | Bacameter | Deteksi anomali pembacaan meter air (ekstrim naik/turun) | Indikator visual grafik anomali dan sebaran titik koordinat GIS |

#### Kebutuhan Non-Fungsional (Parameter Terukur)
| No | Kategori | Spesifikasi Kebutuhan Non-Fungsional | Metrik Evaluasi |
| :---: | :--- | :--- | :--- |
| **NFR-01** | Kinerja (Performance) | Waktu respon penyajian data dashboard | Latensi response API backend $\le 800\text{ ms}$ |
| **NFR-02** | Ketersediaan (Availability) | Sistem beroperasi melayani kebutuhan manajemen | SLA Uptime minimal **$99.0\%$** pada jam operasional |
| **NFR-03** | Keamanan Data | Enkripsi data sensitif (keuangan & payroll) | TLS 1.3 over HTTPS, Argon2id password hashing, RBAC |
| **NFR-04** | Audit & Logging | Pencatatan setiap akses menu dashboard | Log waktu akses, IP address, User ID, status response |

---

<!-- Running Header Breadcrumb: Aurora ❯ Bab 2: Arsitektur Sistem -->
# 2 ARSITEKTUR SISTEM

### 2.1 Alur Kerja Sistem
Berikut alur kerja pertukaran data standar untuk penyajian modul analitik pada dashboard:

| No | Tahapan Alur | Deskripsi Proses Eksekusi | Keterangan Teknis |
| :---: | :--- | :--- | :--- |
| **1** | Inisiasi Permintaan | Pengguna mengakses menu dashboard melalui browser. | Trigger HTTP GET via Next.js client |
| **2** | Verifikasi Sesi & SSO | Sistem memvalidasi token JWT pengguna dan izin menu. | Middleware check otorisasi RBAC |
| **3** | Pengambilan Data Cache | Backend memeriksa ketersediaan cache data di Redis. | Key: `aurora:cache:[modul]:[periode]` |
| **4** | Ekstraksi Data Sumber | Jika *cache miss*, backend menarik data dari DB operasional. | Query PHQL dengan *prepared statement* |
| **5** | Agregasi & Formula | Backend menghitung total nominal, persentase, dan tren. | Pembulatan 2 digit desimal presisi |
| **6** | Pengiriman JSON HTTPS | Data terformat dikirimkan ke frontend klien. | Standar payload JSON dengan kompresi Gzip |
| **7** | Visualisasi Klien | Frontend me-render angka indikator, tabel, dan grafik. | Komponen React 19 + Chart.js / ECharts |
| **8** | Audit Trail Log | Mencatat aktivitas akses menu ke tabel log sistem. | Ditulis asinkron tanpa membebani latensi UI |

### 2.2 Use Case Diagram

```mermaid
flowchart LR
    User["👤 Admin / Manajemen"]
    SSO["🔑 SSO Portal Tirta Patriot"]
    Dash["📊 Dashboard Aurora"]

    User -->|"1. Login Kredensial"| SSO
    SSO -->|"2. Verifikasi & Token JWT"| User
    User -->|"3. Akses Menu Berizin"| Dash
    
    subgraph Modul Monitoring
        Dash --> Mod_Billing["Billing & DRD"]
        Dash --> Mod_Bacameter["Bacameter & Anomali"]
        Dash --> Mod_Pengaduan["Pengaduan Pelanggan"]
        Dash --> Mod_Keuangan["Akuntansi & Anggaran"]
        Dash --> Mod_Aset["Aset & Kepegawaian"]
    end
```

### 2.3 Spesifikasi Runtime Teknis
- **Web Frontend**: React 19.2.3, Next.js v16.1.6 (Node.js runtime LTS).
- **Web Backend**: PHP 7.3+ / 8.x, Framework Phalcon (High-performance C-extension) / Slim 4 API layer.
- **In-Memory Cache**: Redis 6.x / 7.x (TTL 300 detik untuk dashboard caching).
- **Relational Database**: PostgreSQL / MySQL (Replika Read-Only untuk pelaporan).

---

<!-- Running Header Breadcrumb: Aurora ❯ Bab 3: Desain Rinci Komponen -->
# 3 DESAIN RINCI KOMPONEN (POLA 6-PILAR)

### 3.1 Komponen: Modul Billing

#### A. Deskripsi & Nilai Bisnis Modul
Modul Billing menyajikan metrik penerimaan tagihan air dan non-air, evaluasi Daftar Rekening Ditagih (DRD), pemantauan loket PPOB, serta efisiensi penagihan per zona secara *read-only* guna mendukung pengambilan keputusan manajemen keuangan.

#### B. Formula Bisnis & Kalkulasi Matematis
1. **Persentase Efisiensi Penagihan (%)**:
   $$\text{Efisiensi} = \left( \frac{\text{Realisasi Penerimaan Rekening Air (Rp)}}{\text{Total DRD Bulan Berjalan (Rp)}} \right) \times 100\%$$
2. **Aturan Batas (Edge Cases & Boundary Conditions)**:
   - Jika $\text{Total DRD} = 0$, fungsi wajib mengembalikan nilai `0.00%` (mencegah *ZeroDivisionError*).
   - Seluruh nominal mata uang dibulatkan ke format Rupiah standar, dan persentase diformat presisi 2 angka di belakang koma.

#### C. Tabel Business Rules
| Kode | Nama Aturan | Deskripsi Aturan Teknis |
| :---: | :--- | :--- |
| **BR-01** | *Read-Only Enforcement* | Data tagihan murni dibaca melalui API, dashboard tidak menyediakan tombol manipulasi data. |
| **BR-02** | *Periodic Sync & Refresh* | Dashboard memperbarui ringkasan data setiap 300 detik (5 menit). |
| **BR-03** | *Auto-Sliding Carousel* | Panel perbandingan efisiensi zona dan loket PPOB berganti visual otomatis setiap 10 detik. |
| **BR-04** | *Role-Based Filtering* | Staf Cabang hanya dapat melihat data zonanya, sedangkan Direksi melihat data konsolidasi. |

#### D. Tabel Dependensi Modul
| No | Kategori | Komponen Dependensi | Deskripsi Ketergantungan |
| :---: | :--- | :--- | :--- |
| **1** | Master Data | Data Pelanggan & Golongan | Ditarik dari database master sistem billing eksisting. |
| **2** | Transaksi | Rekening Air & Loket PPOB | Data transaksi pembayaran harian dari mitra perbankan. |
| **3** | Integrasi API | `Endpoint /billing/summary` | Microservice penyedia agregasi data keuangan billing. |
| **4** | Hak Akses | Role `Finance` & `Management` | Otorisasi menu berdasarkan token SSO. |

#### E. Kontrak API & JSON Schema DTO
- **HTTP Method**: `GET`
- **Path**: `/api/v1/billing/summary`
- **Request Headers**:
  - `Authorization: Bearer <JWT_SSO_TOKEN>`
  - `Accept: application/json`
- **Response Payload (JSON DTO)**:
```json
{
  "status": "success",
  "data_timestamp": "2026-08-28T14:40:21+07:00",
  "is_cached": true,
  "summary": {
    "active_customers": 129774,
    "water_revenue": 17106809685.00,
    "non_water_revenue": 1769948904.00,
    "total_revenue": 17137462232.00,
    "revenue_trend_percentage": -7.16
  },
  "efficiency": {
    "drd_nominal": 19573458100.00,
    "realized_nominal": 15292151100.00,
    "efficiency_rate": 78.13,
    "previous_month_rate": 81.63,
    "delta": -3.50
  }
}
```

#### F. Arsitektur Teknis, Caching & Resilience Fallback
- **Service Class**: `App\Services\BillingAggregationService`
- **Strategi Caching**:
  - Mesin: **Redis In-Memory** (Key: `aurora:billing:summary:YYYYMM`).
  - TTL (Time-To-Live): 300 detik.
- **Resilience & Fallback Handling**:
  - *Degraded State*: Jika API database billing *timeout* (>3 detik), sistem menampilkan data cache terakhir disertai banner peringatan (*Stale Data Warning*).
  - *Loading State*: Frontend menampilkan *Skeleton UI* abu-abu halus selama proses *fetching*.
- **Spesifikasi Komponen Frontend (Next.js / TypeScript)**:
```typescript
export interface BillingMetricProps {
  activeCustomers: number;
  totalRevenue: number;
  waterRevenue: number;
  nonWaterRevenue: number;
  efficiencyRate: number;
  isStaleData: boolean;
}
```

---

<!-- Running Header Breadcrumb: Aurora ❯ Bab 4: Antarmuka Sistem -->
# 4 ANTARMUKA SISTEM (UI SPECIFICATIONS)

### 4.1 Tata Letak & Anotasi Panel Billing

```
┌────────────────────────────────────────────────────────────────────────┐
│  [PELANGGAN AKTIF]         [PENERIMAAN AIR]       [PENERIMAAN NON-AIR] │
│  129.774 Rekening          Rp 17.106.809.685      Rp 1.769.948.904     │
│  (+0.35% vs bln lalu)      (-6.84% vs bln lalu)   (Donut Chart Rincian)│
├──────────────────────────────────────┬─────────────────────────────────┤
│  EFISIENSI & EFEKTIVITAS PENAGIHAN   │  PANEL GESER LOKET PPOB & ZONA  │
│  [ Gauge Chart: 78.13% ]             │  Tabel Efisiensi Zona I s/d V   │
│  DRD Realisasi : Rp 15.29 M          │  (Auto-Slide setiap 10 detik)   │
│  Target DRD    : Rp 19.57 M          │  Mitra Bank Mandiri, BJB, Pos   │
├──────────────────────────────────────┴─────────────────────────────────┤
│  GRAFIK PERBANDINGAN DRD TAHUN BERJALAN VS TAHUN LALU                  │
│  [ Bar Chart Bulanan: Jan - Des (Kuning: Thn Lalu, Biru: Thn Ini) ]   │
└────────────────────────────────────────────────────────────────────────┘
```

#### Anotasi Fungsi Panel:
1. **Kartu Indikator Metrik (Atas)**: Menampilkan angka penerimaan kas secara ringkas dengan indikator delta persentase (hijau untuk naik, merah untuk turun).
2. **Gauge Chart Efisiensi (Kiri Tengah)**: Indikator pencapaian target penagihan terhadap DRD bulan berjalan.
3. **Panel Geser Otomatis (Kanan Tengah)**: Menghemat ruang layar dengan merotasi data efisiensi zona dan data perbankan PPOB secara berkala.
4. **Grafik Historis Tahunan (Bawah)**: Grafik komparasi performa pendapatan antar tahun.

---

<!-- Running Footer: Internal Use Only - Perumda Tirta Patriot | Halaman 12 dari 12 -->
