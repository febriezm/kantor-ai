# Engineering Standards: Standar Baku Penamaan Variabel & Kode Multi-Layer
> **Sistem**: Seluruh Modul Aplikasi Dashboard Management Aurora  
> **Pemilik Proyek**: Perumda Air Minum Tirta Patriot Kota Bekasi  
> **Status**: Standar Resmi Wajib (Mandatory Default Standard)  
> **Revisi**: 1.0 (November 2026)

---

## 1. Filosofi & Pemisahan Tanggung Jawab per Layer (*Separation of Concerns*)

Untuk menjaga kebersihan kode (*clean code*), konsistensi pembacaan (*readability*), dan mencegah ambiguitas antar komponen, tim pengembang Aurora menerapkan konvensi penamaan variabel terstruktur berdasarkan layer dan bahasa:

```
[1. PHP Backend (camelCase)] ──> [2. HTTP / Form Input (snake_case)]
             │                                     │
             ▼                                     ▼
[3. Database (snake_case)]   <── [4. JavaScript Frontend (camelCase)]
             │                                     │
             ▼                                     ▼
[5. HTML / DOM (kebab-case)] <── [6. Routing / URL (kebab-case)]
```

---

## 2. Matriks Standar Penamaan Baku (The Aurora Code Naming Matrix)

| Konteks / Layer | Format Baku | Contoh Wajib (Compliant) | Contoh Terlarang (Non-Compliant) |
| :--- | :--- | :--- | :--- |
| **PHP: Variabel Lokal & Argumen** | **`camelCase`** *(PSR-12 / PER)* | `$tanggalAwal`, `$userId`, `$satuanList`, `$builder` | `$tanggal_awal`, `$user_id`, `$tgl_awal` |
| **PHP: Method & Function** | **`camelCase`** *(PSR-1)* | `buildFilterConditions()`, `indexAction()`, `getVal()` | `build_filter_conditions()`, `get_val()` |
| **PHP: Properti Class** | **`camelCase`** | `protected $modelClass;`, `private $dataCache;` | `protected $model_class;` |
| **PHP: Konstanta Class / Global** | **`UPPER_SNAKE_CASE`** | `DEFAULT_TTL`, `MAX_ATTEMPTS`, `ROLE_SUPERADMIN` | `defaultTtl`, `maxAttempts` |
| **PHP: Class, Interface, Trait** | **`PascalCase`** *(PSR-1)* | `BaseController`, `LogAksesModel`, `ReportTrait` | `base_controller`, `logAksesModel` |
| **Database: Tabel & Kolom** | **`snake_case`** *(SQL Standard)* | `master_barang`, `kode_barang`, `created_at` | `masterBarang`, `kodeBarang` |
| **JavaScript: Variabel & Fungsi** | **`camelCase`** *(ES Standard)* | `defaultUrl`, `rowData`, `viewDatatable()`, `table` | `default_url`, `row_data`, `view_datatable` |
| **JavaScript: Konstanta Global** | **`UPPER_SNAKE_CASE`** | `BASE_URL`, `CSRF_TOKEN`, `AMBANG_MS` | `baseUrl`, `csrfToken` |
| **HTML / DOM: ID & CSS Class** | **`kebab-case`** *(HTML5)* | `id="btn-filter"`, `id="manage-modal"`, `.table-card` | `id="btn_filter"`, `id="manageModal"` |
| **Routing & Segmen URL** | **`kebab-case`** *(Baku PM)* | `/setting/otoritas-menu`, `/master/data-barang` | `/setting/otoritas_menu` |

---

## 3. Aturan Transisi Pragmatis PHP ke Database & View

Dalam ekosistem MVC Phalcon, pertukaran data antar-layer diatur oleh 3 aturan pragmatis:

### 3.1 Data Mentah Database (`$row` / Array Fetch)
- **Aturan**: Array asosiatif hasil query langsung database (`$stmt->fetch()` atau `$db->fetchAll()`) **tetap mempertahankan nama kolom aslinya (`snake_case`)**.
- **Larangan**: Dilarang melakukan konversi manual array DB ke camelCase jika hanya memperberat runtime overhead.
```php
// COMPLIANT:
$barang = $this->db->fetchOne("SELECT kode_barang, nama_barang FROM master_barang");
$kodeBarang = $barang['kode_barang']; // Variabel lokal PHP camelCase, key array tetap kolom DB
```

### 3.2 Penangkapan Parameter HTTP Input (`POST` / `GET`)
- **Aturan**: Parameter form yang mencerminkan kolom database tetap berformat `snake_case` (misal `filter_tanggal_awal_temp`, `id_edit`, `search_role_id`), namun saat ditampung ke dalam variabel lokal PHP Controller, **wajib menggunakan `camelCase`**:
```php
// SEBELUM (NON-COMPLIANT):
$tanggal_awal  = Request::getPost('filter_tanggal_awal_temp');
$user_id       = Request::getPost('id_user');

// SESUDAH (COMPLIANT):
$tanggalAwal   = Request::getPost('filter_tanggal_awal_temp');
$userId        = Request::getPost('id_user');
```

### 3.3 Variabel Otorisasi & Session Template Volt
- Variabel bawaan session / otorisasi yang telah tertanam di template Volt (`is_can_insert`, `is_can_update`, `is_can_delete`, `is_hak_ubah`) dipertahankan apa adanya demi stabilitas kompatibilitas ke belakang (*backward compatibility*).

---

## 4. Panduan Validasi Gatekeeper Tim
Setiap peran memiliki tanggung jawab kendali mutu (*gatekeeper*):
1. **Solution Architect**: Memastikan kontrak OpenAPI mematuhi standar parameter `camelCase` / `snake_case` sesuai lapisan API.
2. **Full-Stack Engineer**: Menulis seluruh variabel lokal, method, dan properti baru dalam format `camelCase`.
3. **QA Specialist**: Meninjau (*code review*) dan menolak PR/perubahan kode yang mencampurkan `snake_case` pada variabel lokal PHP.
