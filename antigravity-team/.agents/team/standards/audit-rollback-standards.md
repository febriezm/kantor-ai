# Engineering Standards: Standar Mutlak Audit Trail, Pencatatan Delta, & Rollback Engine (The Zero-Overhead Audit & Rollback Guarantee)

> **Status**: RATIFIED & DEFAULT STANDARD  
> **Target Ekosistem**: Seluruh Modul Aplikasi Dashboard Management Aurora  
> **Otoritas Penegakan**: Aurora Multi-Agent Development Team (@aurora-team)  
> **Terakhir Diperbarui**: November 2026  

---

## 1. Ikhtisar & Filosofi Utama
Standar ini menetapkan aturan baku dan non-negotiable mengenai **Audit Trail (Pencatatan Riwayat Aktivitas Terstruktur)** dan **Rollback Engine (Mesin Pemulihan Data Seketika)** pada seluruh modul di ekosistem **Aurora Dashboard Management**.

Sesuai instruksi baku Project Manager (PM), **SELURUH MODUL APLIKASI YANG MEMILIKI FITUR UBAH (UPDATE) DAN HAPUS (DELETE)** wajib secara otomatis mencatat riwayat perubahannya dan menyediakan kemampuan pemulihan data (*one-click rollback*).

Filosofi rekayasa utamanya adalah:
1. **Universal Mutation Tracking**: Setiap mutasi data bisnis (`UPDATE` dan `DELETE`) wajib terekam secara otomatis tanpa membutuhkan koding manual berulang di tingkat Controller.
2. **Zero-Overhead & High Performance**: Pencatatan log mutasi dan pembacaan riwayat aktivitas **DILARANG KERAS** membebani kinerja server database maupun memicu waktu muat (*load time*) yang lambat.
3. **Pencatatan Dirty Delta (Zero Noise Logging)**: Sistem hanya mencatat entri log jika terdapat nilai kolom bisnis yang benar-benar berubah (*dirty attributes*). Operasi `save()` tanpa perubahan data nyata tidak boleh mengotori tabel log.
4. **Idempotent & Transaction-Safe Rollback**: Operasi pemulihan data dijalankan di dalam blok transaksi basis data terisolasi, aman dari tabrakan kunci (*key collision*), serta memiliki proteksi idempotensi (tidak dapat di-rollback ganda).
5. **Otorisasi Ketat Berbasis RBAC**: Tombol dan kemampuan eksekusi rollback hanya diberikan kepada pengguna yang memiliki hak akses ubah (`is_hak_ubah == '1'`) pada modul `setting/log-akses`.
6. **UI/UX Ramah Orang Awam**: Tampilan riwayat aktivitas dirancang informatif, bersih, dan mudah dipahami oleh pengguna non-teknis, dilengkapi dengan **Modal Visual Diff** komparatif nilai lama vs nilai baru.

---

## 2. Aturan Mutlak 1: Perekaman Mutasi Otomatis via `LoggableModelTrait`

### 2.1 Pemasangan Wajib pada Seluruh Model Mutasi
Setiap Model Phalcon yang mengelola tabel bisnis dengan izin ubah dan hapus **WAJIB** menyertakan trait:
```php
namespace App\Modules\Master\Barang;

use Core\Model;
use App\Traits\LoggableModelTrait;

class BarangModel extends Model
{
    use LoggableModelTrait;

    public $id;
    public $kode_barang;
    public $nama_barang;
    // ...
}
```

### 2.2 Siklus Hidup Hook (*Lifecycle Hooks*)
Trait `LoggableModelTrait` mengintersepsi event bawaan ORM Phalcon:
- `beforeUpdate()`: Menangkap snapshot kondisi data awal (`$this->oldData`) sebelum mutasi disimpan ke database.
- `beforeDelete()`: Menangkap snapshot lengkap seluruh kolom baris sebelum dieksekusi penghapusan.
- `afterCreate()`: Mencatat penambahan data (`INSERT`) beserta ringkasan nilai awal.
- `afterUpdate()`: Menghitung perbedaan nilai kolom (*dirty delta*). Jika terbukti ada perubahan, mencatat log `UPDATE` dengan opsi `can_rollback = 1`.
- `afterDelete()`: Mencatat snapshot data yang terhapus dengan opsi `can_rollback = 1`.

---

## 3. Aturan Mutlak 2: Pencatatan Dirty Delta (Zero Noise Logging)

### 3.1 Eliminasi False Updates
Pada method `afterUpdate()`, trait melakukan komparasi nilai lama vs nilai baru:
```php
$changedFields = [];
foreach ($newData as $col => $val) {
    if ($col === 'updated_at') {
        continue; // Abaikan kolom timestamp teknis
    }
    $oldVal = $this->oldData[$col] ?? null;
    if ($oldVal != $val) {
        $changedFields[] = $col;
    }
}

// JIKA TIDAK ADA PERUBAHAN NYATA, BATALKAN PENCATATAN LOG
if (empty($changedFields)) {
    return;
}
```

### 3.2 Deskripsi Aktivitas yang Manusiawi
Pesan log pada kolom `message` **DILARANG** berformat raw JSON kaku, melainkan wajib menghasilkan narasi yang mudah dipahami:
```
Mengubah data Master Barang "Pipa Galvanis 2 Inch" (ID: 15) [Kolom: nama_barang, harga, satuan]
Menghapus data Master Satuan Kerja "Bagian Distribusi" (ID: 4)
```

---

## 4. Aturan Mutlak 3: Arsitektur Zero-Overhead & Anti-Beban Server

### 4.1 Penulisan Log Berkecepatan Mikro-detik (< 2ms)
- Menggunakan operasi insert kamus native PDO:
  ```php
  $db->insertAsDict('system_log_akses', $row);
  ```
- **Peniadaan Disk I/O Sinkron**: Penulisan berkas teks disk sinkron (`file_put_contents`) pada penanganan HTTP interaktif ditiadakan karena disk I/O dapat memicu latensi hingga puluhan milidetik saat traffic padat.

### 4.2 Skema Tabel & 4 Indeks Komposit Presisi
Tabel `system_log_akses` diperkaya kolom audit terstruktur dan didukung indeks presisi:
```sql
ALTER TABLE system_log_akses
  ADD COLUMN action_type VARCHAR(30) NULL AFTER action,
  ADD COLUMN table_name VARCHAR(100) NULL AFTER action_type,
  ADD COLUMN record_id VARCHAR(100) NULL AFTER table_name,
  ADD COLUMN primary_key VARCHAR(50) DEFAULT 'id' AFTER record_id,
  ADD COLUMN changed_fields TEXT NULL AFTER primary_key,
  ADD COLUMN can_rollback TINYINT(1) DEFAULT 0 AFTER changed_fields,
  ADD COLUMN is_rolled_back TINYINT(1) DEFAULT 0 AFTER can_rollback,
  ADD COLUMN rolled_back_at DATETIME NULL AFTER is_rolled_back,
  ADD COLUMN rolled_back_by INT UNSIGNED NULL AFTER rolled_back_at;

-- Indeks Performa Tinggi
ALTER TABLE system_log_akses
  ADD INDEX idx_log_user_times (id_user, times),
  ADD INDEX idx_log_times (times),
  ADD INDEX idx_log_table_record (table_name, record_id),
  ADD INDEX idx_log_action_type (action_type);
```

### 4.3 Proyeksi Selektif Ringan pada DataTables (95% Network & RAM Savings)
Pada Controller `Setting\LogAkses\Controller::datatableAction()`, query paginasi **DILARANG MEMILIH SELURUH KOLOM (`SELECT *`)**:
- ❌ **DILARANG**: Memuat kolom `data_before` dan `data_after` (tipe `LONGTEXT`) ke dalam daftar DataTables.
- ✅ **WAJIB**: Memilih HANYA kolom ringkasan tampilan:
  ```php
  $builder = $this->modelsManager->createBuilder()
      ->columns([
          'id', 'id_user', 'username', 'name', 'ip', 'times',
          'message', 'controller', 'action', 'action_type',
          'table_name', 'record_id', 'can_rollback', 'is_rolled_back', 'response'
      ])
      ->from(LogAksesModel::class);
  ```
Data lengkap snapshot `data_before` dan `data_after` **HANYA DIAMBIL SECARA ON-DEMAND** saat pengguna menekan tombol "Detail / Diff" melalui endpoint `@routeGet('/detail/{id:[0-9]+}')`.

---

## 5. Aturan Mutlak 4: Mesin Rollback Seketika (`RollbackService`)

### 5.1 Penanganan Rollback UPDATE
1. Sistem membaca snapshot `data_before` dari entri log.
2. Membuka transaksi basis data (`$db->begin()`).
3. Memperbarui baris terkait di tabel target dengan nilai dari `data_before` (mengabaikan kolom `updated_at` atau kunci utama).
4. Menandai entri log: `is_rolled_back = 1`, `rolled_back_at = NOW()`, `rolled_back_by = $userId`.
5. Menulis entri log audit baru bertipe `ROLLBACK_UPDATE` yang mencatat aksi pemulihan tersebut.
6. Melakukan komit transaksi (`$db->commit()`).

### 5.2 Penanganan Rollback DELETE (Restorasi Data)
1. Sistem membaca snapshot baris penuh dari `data_before`.
2. Membuka transaksi basis data (`$db->begin()`).
3. Memeriksa apakah ID / Primary Key sudah terisi oleh data lain (mencegah tabrakan kunci).
4. Melakukan `insertAsDict()` kembali ke tabel target dengan data asli.
5. Menandai log terhapus: `is_rolled_back = 1`, `rolled_back_at = NOW()`, `rolled_back_by = $userId`.
6. Menulis entri log audit bertipe `ROLLBACK_DELETE`.
7. Melakukan komit transaksi (`$db->commit()`).

### 5.3 Proteksi Idempotensi
Jika sebuah log sudah memiliki `is_rolled_back == 1`, permintaan rollback berikutnya wajib langsung ditolak dengan pesan:
```
"Perubahan ini sudah pernah di-rollback sebelumnya pada [timestamp]."
```

---

## 6. Aturan Mutlak 5: Otorisasi & Hak Akses Rollback (RBAC)

### 6.1 Pemetaan Otoritas Menu
Fitur rollback menginduk pada otorisasi modul `setting/log-akses`:
```php
$isCanRollback = ($this->is_hak_ubah == '1');
```

### 6.2 Proteksi Berlapis (Frontend & Backend)
1. **Frontend**: Tombol **Rollback** pada baris DataTables maupun di dalam Modal Visual Diff hanya di-render jika `is_can_rollback === true` dan status baris memenuhi syarat (`can_rollback == 1 && is_rolled_back == 0`).
2. **Backend**: Endpoint `@routePost('/rollback')` wajib memeriksa:
   ```php
   if ($this->is_hak_ubah != '1') {
       return $this->responseJsonEnglish(false, 1, 'Access denied. You do not have permission to perform rollback.');
   }
   ```
3. **Proteksi Token CSRF**: Setiap panggilan AJAX rollback wajib menyertakan token CSRF (`X-CSRF-Token` atau field `csrf_token`).

---

## 7. Aturan Mutlak 6: Antarmuka UI/UX Ramah Orang Awam (Visual Diff Modal)

### 7.1 Standar Tampilan Tabel Indeks
1. **Zero Horizontal Scroll**: Seluruh elemen tabel mematuhi aturan baku `overflow-x: hidden`, `white-space: normal`, dan lebar kolom proporsional.
2. **Badge Status Aksi Semantik**:
   - `INSERT`: `<span class="badge bg-success-subtle text-success">TAMBAH</span>`
   - `UPDATE`: `<span class="badge bg-warning-subtle text-warning">UBAH</span>`
   - `DELETE`: `<span class="badge bg-danger-subtle text-danger">HAPUS</span>`
   - `ROLLBACK`: `<span class="badge bg-info-subtle text-info">PULIHKAN</span>`
3. **Badge Kemampuan Rollback**:
   - Belum di-rollback: `<span class="badge bg-success-subtle text-success"><i class="fas fa-undo"></i> Bisa Rollback</span>`
   - Sudah di-rollback: `<span class="badge bg-secondary-subtle text-secondary"><i class="fas fa-check-circle"></i> Dipulihkan</span>`

### 7.2 Modal Visual Diff Komparatif
Saat tombol **Detail** ditekan:
- Menyajikan ringkasan metadata: Waktu, Pelaksana, Modul Target, ID Data, dan Penindak Rollback (jika sudah dipulihkan).
- Tabel komparatif 3 kolom: **Nama Field**, **Nilai Sebelum (Lama)**, dan **Nilai Sesudah (Baru)**.
- Nilai lama yang berubah diberi latar merah lembut (`#fef2f2`, teks `#991b1b`).
- Nilai baru yang berubah diberi latar hijau lembut (`#f0fdf4`, teks `#166534`).
- Dilengkapi toggle switch interaktif: **"Hanya tampilkan field yang berubah"**.
- Tombol **Pulihkan Data Ini (Rollback)** di dalam modal dilengkapi konfirmasi dialog interaktif (`$.confirm`).

---

## 8. Aturan Wajib untuk Setiap Modul Baru di Masa Depan
Setiap agen (Solution Architect, Full-Stack Engineer, QA Tester) wajib mematuhi aturan berikut saat menerima instruksi pembuatan modul baru:
1. **Solution Architect**: Wajib memasukkan spesifikasi audit trail & rollback ke dalam PRD/WBS untuk setiap entitas yang memiliki hak ubah/hapus.
2. **Full-Stack Engineer**: Wajib memasang `use \App\Traits\LoggableModelTrait;` pada setiap model yang dibuat, serta mendaftarkan nama manusiawi tabel ke dalam kamus `RollbackService::getHumanTableName()`.
3. **QA Tester**: Wajib menguji siklus hidup pencatatan log (Create, Update, Delete) dan memverifikasi fungsionalitas rollback sebelum modul dinyatakan selesai.

---

## 9. Standar Mutlak Penyimpanan Identitas Pembuat & Pengubah Data (The String Username Standard)

> Sesuai instruksi baku Project Manager (PM), **pencatatan nama pembuat (`user_create`) dan nama pengubah data (`last_update_by` / `user_update`) WAJIB MENYIMPAN STRING NAMA PENGGUNA (`username`), BUKAN USER ID INTEGER (`INT`)**.

### 9.1 Alasan & Landasan Rekayasa
1. **Kekebalan Mutlak dari Penghapusan Pengguna (*User Deletion Immunity*)**: Jika akun pengguna dihapus dari tabel `system_user` (`DELETE FROM system_user WHERE id = :id`), referensi berbasis ID integer akan menjadi *orphan / dangling* yang menghasilkan `NULL` saat di-join. Dengan menyimpan string `username`, identitas pembuat/pengubah tetap utuh, valid, dan dapat diaudit selamanya oleh auditor internal maupun eksternal.
2. **Kemandirian Audit (*Self-Contained Audit Trail*)**: Setiap baris data membawa identitas penanggung jawabnya secara langsung tanpa ketergantungan relasional yang rentan.
3. **Eliminasi Overhead Kueri JOIN**: Tampilan DataTables, pencarian, dan cetakan laporan Excel/PDF tidak perlu melakukan `LEFT JOIN system_user` hanya untuk membaca nama pembuat/pengubah.

### 9.2 Spesifikasi Teknis Skema Basis Data
- **Kolom Pembuat**: `user_create VARCHAR(100) NULL DEFAULT NULL COMMENT 'Username pembuat data'`
- **Kolom Pengubah**: `last_update_by VARCHAR(100) NULL DEFAULT NULL COMMENT 'Username pengubah data terakhir'`
- **Nilai yang Disimpan**: String unik `username` pengguna (contoh: `'superadmin'`, `'budi_keuangan'`).

### 9.3 Otomasi via `LoggableModelTrait`
Untuk mencegah kelalaian pengembang, `App\Traits\LoggableModelTrait` mengotomatisasi pengisian kolom ini pada siklus hidup model:
- `beforeCreate()`: Jika model/tabel memiliki atribut `user_create` dan bernilai kosong, otomatis diisi dengan `username` dari sesi pengguna aktif (`$session->get('user')['username'] ?? 'system'`).
- `beforeUpdate()`: Jika model/tabel memiliki atribut `last_update_by`, otomatis diisi dengan `username` dari sesi pengguna aktif.
