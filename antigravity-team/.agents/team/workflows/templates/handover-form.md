# Formulir Serah Terima Tugas Bilateral (Bilateral Handover Form)

Dokumen ini merupakan formulir resmi yang **WAJIB** digunakan untuk setiap transaksi serah terima tugas bilateral antar peran (Handover H1 hingga H7). Formulir ini menjamin bahwa seluruh prasyarat (*DoR* dan *DoD*) terpenuhi sebelum tanggung jawab dialihkan.

---

## 1. Metadata Serah Terima

| Atribut | Nilai / Keterangan |
| :--- | :--- |
| **Kode Handover** | `[ H1 / H2 / H3 / H4 / H5 / H6 / H7 ]` |
| **Nama Fitur / Modul** | `[Nama Fitur / Modul]` |
| **ID Tiket / Epic** | `[AUR-XXXX]` |
| **Tanggal & Waktu Transaksi** | `[YYYY-MM-DD HH:MM WIB]` |
| **Peran Pengirim (Sender)** | `[ PM / Technical BA / Architect / Programmer / QA / Tech Writer ]` |
| **Nama Pengirim** | `[Nama Lengkap Pengirim]` |
| **Peran Penerima (Receiver)** | `[ Technical BA / Architect / Programmer / QA / PM / Tech Writer ]` |
| **Nama Penerima** | `[Nama Lengkap Penerima]` |
| **Target SLA Peninjauan** | `[ 2 Jam / 4 Jam / 8 Jam / 16 Jam ]` |

---

## 2. Pemetaan Kode Kontrak Handover

Pilih salah satu sesuai transaksi serah terima yang sedang berlangsung:
- [ ] **H1: PM ➔ Technical BA** (Serah Terima Feature Brief & Sasaran Bisnis)
- [ ] **H2: Technical BA ➔ Architect** (Serah Terima PRD, User Stories Gherkin, & WBS)
- [ ] **H3: Architect ➔ Programmer** (Serah Terima Arsitektur, DDL SQL, OpenAPI 3.0, & ADR)
- [ ] **H4: Programmer ➔ QA / Tester** (Serah Terima Branch Git, Staging Deploy, PHPUnit >=80%)
- [ ] **H5: QA / Tester ➔ PM** (Serah Terima Laporan Otomatis, Playwright Zero-Console, QA Sign-Off)
- [ ] **H6: PM ➔ Technical Writer** (Pencatatan Registri Modul [PENDING] & Trigger Dokumentasi On-Demand)
- [ ] **H7: Technical Writer / QA ➔ PM** (Serah Terima Kesiapan Rilis / Paket Dokumen Final jika di-order PM)

---

## 3. Paket Artefak yang Dilampirkan (Deliverables Attached)

Centang dan sertakan tautan (*link* atau path direktori) seluruh artefak yang diserahkan:

| Status | Tipe Artefak | Lokasi / Tautan / Commit Hash | Catatan Verifikasi |
| :---: | :--- | :--- | :--- |
| [ ] | Dokumen Spesifikasi / PRD / Brief | `path/to/spec.md` | Memenuhi DoR penerima |
| [ ] | Skrip Basis Data / DDL SQL | `path/to/schema.sql` | Sintaks tervalidasi di DB |
| [ ] | Kontrak API (OpenAPI 3.0) | `path/to/openapi.yaml` | Lolos validasi skema |
| [ ] | Pull Request / Branch Git | `https://github.com/.../pull/XX` | CI Hijau, PSR-12 clean |
| [ ] | Laporan PHPUnit (Coverage) | `Coverage: ___% (>=80%)` | Seluruh unit test lulus |
| [ ] | Bukti Log Konsol Playwright | `0 error, 0 warning` | Izin PM telah diperoleh |
| [ ] | Sertifikat QA / Persetujuan UAT | `path/to/signoff.md` | 0 P0/P1 cacat terbuka |
| [ ] | Bukti Registri Dokumentasi | `.agents/team/DOCUMENTATION_REGISTRY.md` | Tercatat PENDING / COMPLETED |
| [ ] | Manual Guide & Full SDD | `path/to/manual-guide.md` | Diuji baca dan valid (Jika di-order PM) |

---

## 4. Checklist Verifikasi Gerbang Kualitas (Quality Gate Checklist)

### 4.1 Pernyataan Pengirim (Sender Declaration):
- [ ] Seluruh kriteria *Definition of Done (DoD)* pada tahap pengirim telah dipenuhi 100%.
- [ ] Seluruh artefak telah ditinjau mandiri dan tidak memiliki ambiguitas logika.
- [ ] Lingkungan atau data pendukung (jika relevan) telah siap dan dapat diakses oleh penerima.

### 4.2 Verifikasi Penerima (Receiver Verification):
- [ ] Seluruh kriteria *Definition of Ready (DoR)* pada tahap penerima telah terpenuhi.
- [ ] Artefak yang dilampirkan dapat dibuka, dibaca, dieksekusi, atau diverifikasi secara independen.
- [ ] Batasan masalah dan ekspektasi hasil akhir telah dipahami tanpa keraguan.

---

## 5. Catatan Khusus, Batasan & Risiko (Notes & Constraints)

Jelaskan konteks khusus yang perlu diperhatikan oleh peran penerima:
- **Ketergantungan Eksternal**: `[Misal: Membutuhkan kredensial sandbox pihak ketiga]`
- **Area Berisiko Tinggi**: `[Misal: Perubahan skema indeks pada tabel transaksi bervolume besar]`
- **Hal di luar Ruang Lingkup (Out-of-Scope)**: `[Fitur yang sengaja tidak dimasukkan dalam iterasi ini]`

---

## 6. Keputusan & Penandatanganan Resmi (Sign-Off Decision)

### Status Keputusan Penerima:
- [ ] **ACCEPTED (Diterima Penuh)**: Seluruh prasyarat terpenuhi, pekerjaan tahap berikutnya resmi dimulai.
- [ ] **REJECTED / KICKBACK (Ditolak dengan Catatan)**: Prasyarat belum lengkap, dikembalikan ke pengirim untuk diperbaiki sesuai SLA.

### Tanda Tangan Digital / Persetujuan:

```
PENGIRIM (SENDER):                       PENERIMA (RECEIVER):

Tanda Tangan : _______________________   Tanda Tangan : _______________________
Nama Terang  : [Nama Pengirim]           Nama Terang  : [Nama Penerima]
Peran / Tim  : [Peran Pengirim]          Peran / Tim  : [Peran Penerima]
Tanggal      : [YYYY-MM-DD HH:MM WIB]    Tanggal      : [YYYY-MM-DD HH:MM WIB]
Status       : SUBMITTED                 Status       : [ ACCEPTED / REJECTED ]
```

*(Jika ditolak, cantumkan alasan penolakan dan poin perbaikan yang wajib dipenuhi di bawah ini)*:
> **Catatan Penolakan (Kickback Reason)**:
> 1. ...
> 2. ...
