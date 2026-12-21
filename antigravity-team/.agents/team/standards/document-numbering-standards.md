# Standar Mutlak Penomoran Dokumen Otomatis & Anti-Duplikat (Document Numbering Standards)

> **Status**: Standar Resmi Wajib Tim Aurora (`v1.0.0`, 2026-12-16)  
> **Lingkup**: Seluruh modul transaksional dengan nomor dokumen otomatis/manual (`Pengadaan\Dpb`, `Pengadaan\Op`, `Pengadaan\Bpb`, `Pengadaan\Retur`, serta modul transaksi mendatang seperti `BPP`, `Opname`, `Billing`, dll.).

---

## 1. Tujuan & Prinsip Inti
Menjamin setiap nomor dokumen transaksi yang dihasilkan tombol **Auto** maupun pengosongan field pada form **Tambah** selalu:
1. Melanjutkan **urutan tertinggi dari dokumen aktif yang tersisa di tabel (*Tail Resume*, Opsi 1)** melalui sinkronisasi `system_document_sequence` dan tabel target:
   - Bila dokumen **terakhir** (ekor, mis. `0002` setelah `0001`) dihapus, `reconcileAfterDelete()` menyelaraskan `last_seq` kembali ke urutan tertinggi aktif (`1`), sehingga dokumen Auto berikutnya memakai **`0002`** kembali (rapi, tidak melompat).
   - Bila dokumen **di tengah** (mis. `0002` saat `0003` masih aktif) dihapus, urutan tetap melanjutkan ke **`0004`** agar kronologi tanggal terhadap nomor tetap terjaga.
2. **100% bebas duplikat (`UNIQUE KEY` collision)** meski beberapa pengguna mengklik `Auto` atau menyimpan bersamaan (*race condition*), maupun saat terdapat input nomor manual atau data hasil migrasi/seeder sebelumnya (termasuk pada isolasi transaksi MySQL `REPEATABLE READ`).

---

## 2. Kontrak Backend (`DocumentSequenceService`)

Seluruh modul transaksi **DILARANG** membuat query manual atau meniru logika counter terpisah di Service/Controller; seluruh generasi dan validasi wajib memanggil `App\Services\DocumentSequenceService`:

1. **Pratinjau (`GET /preview-number`)**:
   - Wajib memanggil:
     ```php
     DocumentSequenceService::previewNextNumberForTable(
         $this->db,
         '<JENIS>',      // misal: 'DPB', 'OP', 'BPB', 'RETUR', 'BPP'
         0,              // idOffice
         $periode,       // format YYYYMM
         '<nama_tabel>', // misal: 'pengadaan_dpb', 'mutasi_retur'
         '<kolom_no>',   // misal: 'nosurat', 'no_po', 'no_bpb', 'no_ba'
         '0'             // kodeKantor
     );
     ```
   - Fungsi ini membaca `tableMaxSeq + 1` dari nomor aktif tertinggi di tabel target (`findMaxExistingSequence()`) dan meloncati angka jika nomor kandidat sudah ada.

2. **Resolusi Atomik Saat Simpan / Ubah (Di Dalam Transaksi DB)**:
   - Wajib dipanggil **di dalam** `$this->db->begin() ... $this->db->commit()`:
     ```php
     $noDokumen = DocumentSequenceService::resolveDocumentNumber(
         $this->db,
         '<JENIS>',
         0,
         $periode,
         '<nama_tabel>',
         '<kolom_no>',
         $inputNo,
         $noMode,         // 'auto' atau 'manual'
         $excludeId,      // null saat Tambah, ID record saat Edit
         '<Label>',       // misal: 'BPB', 'Berita Acara'
         '0'
     );
     ```
   - **Perilaku Baku**:
     - **Tambah (`$excludeId === null`) + `no_mode === 'auto'` atau `$inputNo === ''`**: Mengabaikan pratinjau lama yang mungkin basi akibat pengguna paralel lain, mengunci `system_document_sequence` **dan** baris tabel target dengan `SELECT ... FOR UPDATE` (aman pada MySQL `REPEATABLE READ`), mengambil `$tableMaxSeq + 1` (*Tail Resume*), menaikkan urutan hingga kandidat belum terpakai, lalu menyimpan `last_seq` baru dan mengembalikan nomor unik.
     - **Manual (`no_mode === 'manual'` saat berisi nomor khusus)**: Mengunci pengecekan keunikan via `FOR UPDATE` (mengembalikan `HTTP 422` bila sudah terpakai), dan jika format nomor manual cocok dengan pola kanonik `{SEQ}/{KODE}/{JENIS}/PDAM/SKA/{ROMAWI}/{TAHUN}` untuk periode terkait, otomatis menaikkan `system_document_sequence.last_seq` via `bumpSequenceIfHigher()` agar klik **Auto** berikutnya tetap melanjutkan urutan tertinggi.
     - **Edit (`$excludeId > 0`)**: Nomor dokumen wajib terisi (`HTTP 422` jika kosong). Bila nomor tidak berubah dari nilai lama di DB, nilai tetap dipertahankan tanpa mengonsumsi nomor urut baru; bila pengguna mengeklik `Auto` pada mode Edit (`no_mode === 'auto'`), sistem mengalokasikan nomor baru secara atomik.

3. **Rekonsiliasi Setelah Hapus (*Tail Resume*)**:
   - Di dalam transaksi `delete()` / `deleteData()` **tepat setelah baris dokumen dihapus**, modul WAJIB memanggil:
     ```php
     DocumentSequenceService::reconcileAfterDelete(
         $this->db,
         '<JENIS>',
         0,
         $periode,
         '<nama_tabel>',
         '<kolom_no>',
         '0'
     );
     ```
   - Fungsi ini mengunci counter `FOR UPDATE`, membaca `maxExistingSeqInTable` yang tersisa (`FOR UPDATE`), dan menyelaraskan `system_document_sequence.last_seq` ke nilai tersebut agar penghapusan data terakhir otomatis mengembalikan nomor berikutnya ke ekor aktif.

4. **Validasi Pra-Transaksi di Controller**:
   - Pengecekan duplikat non-locking (`Model::findFirst(...)`) pada Controller **HANYA** boleh dijalankan ketika `$noMode !== 'auto'` dan input nomor tidak kosong. Bila `$noMode === 'auto'`, validasi pra-transaksi tidak boleh menolak pratinjau yang kebetulan baru saja diambil pengguna lain agar `resolveDocumentNumber()` dapat mengalokasikan urutan berikutnya secara mulus.

---

## 3. Kontrak Frontend (`views/form.volt` & `views/form.js`)

Setiap form transaksi dengan tombol **Auto** (`#btn-auto-number`) wajib menerapkan pola standar berikut:
1. Menyertakan input tersembunyi di dalam `<form>`:
   ```html
   <input type="hidden" id="no_mode" name="no_mode" value="manual"/>
   ```
2. Saat `#btn-auto-number` berhasil memuat pratinjau dari `/preview-number`:
   - Mengisi nilai input nomor, menyimpan pratinjau ke `$.data('auto-preview', val)`, dan menetapkan `$('#no_mode').val('auto')`.
3. Saat pengguna mengetik di input nomor (`on('input')`):
   - Membandingkan nilai terkini dengan `data('auto-preview')`; bila berbeda, langsung mengubah `$('#no_mode').val('manual')`.
4. Saat `#tanggal` atau `#periode` berubah ketika `$('#no_mode').val() === 'auto'`:
   - Otomatis memanggil ulang pratinjau (`/preview-number`) sehingga bulan Romawi dan tahun pada nomor Auto selalu sinkron dengan periode aktif.
5. Mengirim `no_mode` dalam payload `POST` (`/saveData`, `/store`, `/updateData`, `/update`), serta memperbolehkan input nomor dikosongkan pada mode Tambah untuk memicu penomoran otomatis server.
6. Field nomor pada mode Tambah tidak memakai atribut `required` atau tanda wajib `*`; tanda `*` & `required` hanya aktif saat mode **Edit** (`{% if isEdit %}`).

---

## 4. Sinkronisasi Migrasi / Seeder
Apabila tabel transaksi diisi melalui seeder, migrasi, atau impor data legacy, skrip wajib memanggil `DocumentSequenceService::syncSequenceFloor(...)` per periode agar `system_document_sequence.last_seq` langsung selaras dengan data tertinggi pada tabel target.
