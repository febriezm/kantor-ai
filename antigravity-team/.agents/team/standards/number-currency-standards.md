# Standar Baku Format Angka & Mata Uang (Number & Currency Standards)

> **Status**: Standar Resmi & Wajib (Mandat Mutlak Project Manager - Perumda Air Minum Tirta Patriot)  
> **Versi**: 1.0 (November 2026)  
> **Target Pengguna**: Solution Architect, Programmer (Full-Stack Engineer), QA Tester (Release Specialist)  
> **Ruang Lingkup**: Seluruh form input, modal filter, tabel DataTables, kalkulasi backend, dan ekspor laporan yang memproses data angka/nominal di aplikasi Aurora.

---

## 1. Ikhtisar & Mandat Project Manager

Sesuai instruksi baku Project Manager (PM):
> **"Untuk inputan tipe angka, biasakan gunakan separator angka dan 2 angka desimal. Tolong ingat dan jadikan standar. Namun pastikan format number tersebut tidak menimbulkan error saat kelola data."**

Standar ini mengatur tata kelola data numerik dari hulu (antarmuka input pengguna) hingga hilir (penyimpanan basis data dan kalkulasi logika) dengan mematuhi prinsip **Zero-Error Data Management**:
1. **User Experience Ramah Manusia**: Angka nominal uang, harga, pagu, dan nilai terukur lainnya disajikan dengan pemisah ribuan titik (`.`) dan 2 angka desimal koma (`,`), contoh: `1.250.000,00`.
2. **Kekebalan Integritas Data (Zero Error / Zero Truncation Guarantee)**: Sistem tidak boleh menghasilkan galat `NaN`, validasi macet, atau pemotongan angka menjadi 0 saat data dikirim via AJAX, divalidasi, disimpan ke basis data MySQL `DECIMAL(18,2)`, maupun dikalkulasikan kembali.

---

## 2. Arsitektur 5 Lapis Tata Kelola Angka (The 5-Layer Numeric Pipeline)

```
[1. UI Input Text] ──▶ [2. AutoNumeric v4] ──▶ [3. Form Validator]
                                                       │
                                                       ▼
[5. DB Storage (DECIMAL)] ◀── [4. Backend Helper (clean_number)] ◀── [AJAX Submission]
```

### Lapis 1: Elemen HTML Form Input
- **Larangan Keras**: Dilarang menggunakan `<input type="number">` untuk kolom yang menggunakan format ribuan. Sfesifikasi HTML5 `type="number"` secara ketat memblokir tanda baca lokal (titik ribuan), menyebabkan browser mengosongkan nilai input secara otomatis jika dimasukkan separator.
- **Standar Wajib**: Gunakan `<input type="text">` dengan kelas penanda `.input-currency` atau `.input-number` dan perataan teks ke kanan (`text-end`):
  ```html
  <div class="mb-3">
      <label class="form-label fw-bold" for="harga">Harga Satuan <span class="text-danger">*</span></label>
      <input class="form-control form-control-sm text-end input-currency" 
             type="text" 
             id="harga" 
             name="harga" 
             placeholder="0,00" 
             autocomplete="off" 
             required />
  </div>
  ```

---

### Lapis 2: Inisialisasi AutoNumeric v4 di Frontend
Aplikasi memanfaatkan pustaka lokal mandiri `public/lib_independent/autoNumeric.min.js` (AutoNumeric v4.10.8).

#### Konfigurasi Standar Indonesia (IDR):
```javascript
window.autoNumericOptionsIdr = {
    digitGroupSeparator: '.',
    decimalCharacter: ',',
    decimalPlaces: 2,
    minimumValue: '0',
    unformatOnSubmit: true,
    modifyValueOnWheel: false
};
```

#### Helper Inisialisasi Global (`crud-helper.js`):
Setiap input berkelas `.input-currency` atau `.input-number` diinisialisasi otomatis:
```javascript
function initAutoNumericInputs(container) {
    var scope = container ? $(container) : $(document);
    scope.find('.input-currency').each(function() {
        if (!AutoNumeric.getAutoNumericElement(this)) {
            new AutoNumeric(this, window.autoNumericOptionsIdr);
        }
    });
}
```

#### Pengisian Data Edit (Populate Value):
Saat mengisi data ke form modal edit:
```javascript
// BENAR: Gunakan AutoNumeric.set() agar format otomatis teraplikasi
var anElement = AutoNumeric.getAutoNumericElement('#harga');
if (anElement) {
    anElement.set(rowData.harga || 0);
} else {
    $('#harga').val(rowData.harga);
}
```

---

### Lapis 3: Validasi Form Frontend (jQuery Validate Integration)
Pustaka `jquery.validate.min.js` secara bawaan menolak angka berpemisah titik atau koma jika menggunakan aturan `number: true`.

#### Standar Validator Kustom `currency`:
Wajib menambahkan method validator kustom secara global di `crud-helper.js` / template dasar:
```javascript
if (window.jQuery && jQuery.validator) {
    jQuery.validator.addMethod("currency", function(value, element) {
        if (this.optional(element)) return true;
        // Bersihkan titik ribuan dan ubah koma desimal ke titik standar float
        var clean = value.toString().replace(/\./g, '').replace(',', '.');
        return !isNaN(clean) && !isNaN(parseFloat(clean));
    }, "Format angka atau desimal tidak valid.");
}
```

#### Penggunaan di Script Modul (`views/index.js`):
```javascript
rules: {
    harga: {
        required: true,
        currency: true
    }
},
messages: {
    harga: {
        required: "Harga wajib diisi",
        currency: "Format harga tidak valid (contoh: 150.000,00)"
    }
}
```

---

### Lapis 4: Normalisasi Backend Terpusat (`clean_number()`)
Untuk menjamin keamanan total dari berbagai sumber input (baik pengiriman AJAX unformatted, form submit berformat rupiah, maupun panggilan API), backend menyediakan fungsi helper terpusat di `system/helpers/app_helper.php`.

#### Definisi Helper `clean_number()`:
```php
if (!function_exists('clean_number')) {
    /**
     * Membersihkan dan menormalisasi string input angka/rupiah dengan pemisah ribuan
     * dan koma desimal menjadi float presisi standar untuk database (DECIMAL / FLOAT).
     *
     * @param mixed $value Contoh: "1.250.000,00", "1.250.000", "1250000.50", 1250000
     * @param int $decimals Jumlah angka di belakang desimal (default 2)
     * @return float
     */
    function clean_number($value, int $decimals = 2): float
    {
        if ($value === null || $value === '') {
            return 0.0;
        }
        if (is_numeric($value)) {
            return round((float) $value, $decimals);
        }
        $str = trim((string) $value);
        // Hapus karakter selain angka, titik, koma, dan minus
        $str = preg_replace('/[^\d.,\-]/', '', $str);
        
        // Kasus 1: Mengandung titik dan koma (Format Indo baku: "1.250.000,50")
        if (strpos($str, '.') !== false && strpos($str, ',') !== false) {
            $str = str_replace('.', '', $str);
            $str = str_replace(',', '.', $str);
        } 
        // Kasus 2: Hanya mengandung koma (Desimal koma murni: "1250,50")
        elseif (strpos($str, ',') !== false) {
            $str = str_replace(',', '.', $str);
        } 
        // Kasus 3: Titik muncul lebih dari 1 kali (Ribuan murni: "1.250.000")
        elseif (substr_count($str, '.') > 1) {
            $str = str_replace('.', '', $str);
        }
        // Kasus 4: Titik tunggal (Format float standar "1250000.50"), dibiarkan apa adanya
        
        return round((float) $str, $decimals);
    }
}
```

#### Penggunaan di Controller (CRUD):
```php
public function createAction()
{
    // Menggunakan clean_number() agar input "1.250.000,00" menjadi 1250000.00
    $harga = clean_number($this->request->getPost('harga'));
    
    $model = new MasterBarang();
    $model->harga = $harga; // Aman disimpan ke MySQL DECIMAL(18,2)
    // ...
}
```

---

### Lapis 5: Penyajian Data (DataTables, Modal Diff, & Ekspor)

#### 1. Di DataTables Server-Side:
Kolom angka diformat dengan 2 desimal melalui DataTables column rendering:
```javascript
{
    data: "harga",
    className: "text-end px-2",
    render: function(data) {
        var num = parseFloat(data) || 0;
        return num.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
}
```

#### 2. Di Ekspor Excel (`PhpSpreadsheet`):
Nilai numerik disimpan sebagai float murni, lalu sel diformat secara akuntansi/mata uang:
```php
$sheet->setCellValue('E' . $rowNum, (float) $item->harga);
$sheet->getStyle('E' . $rowNum)->getNumberFormat()->setFormatCode('#,##0.00');
```

#### 3. Di Ekspor PDF (`Fpdf`):
```php
$hargaFormatted = number_format((float) ($item->harga ?? 0), 2, ',', '.');
$pdf->Cell(33, 6, $hargaFormatted, 1, 0, 'R');
```

---

## 3. Matriks Pencegahan Galat (Zero-Error Matrix)

| Potensi Risiko / Masalah | Penyebab | Solusi Baku Standar |
| :--- | :--- | :--- |
| **Input Menghilang saat Diketik** | Penggunaan `<input type="number">` yang menolak separator ribuan titik `.` | Wajib ganti ke `<input type="text" class="input-currency">` dikendalikan AutoNumeric. |
| **Pesan "Format tidak valid" pada Form** | jQuery Validate `number: true` mengasumsikan standar US (`1,250.00`) | Gunakan validator kustom `currency` di `crud-helper.js`. |
| **Nilai Terpotong Menjadi 0 di DB** | String `"1.250.000,00"` di-cast langsung `(float) $val` di PHP menjadi `1.25` | Gunakan `clean_number($val)` yang menormalkan titik ribuan dan koma desimal sebelum masuk DB. |
| **Kelebihan Nilai 100x Lipat** | `str_replace('.', '', $val)` pada nilai unformatted `"100.50"` menjadi `10050` | `clean_number()` secara cerdas mendeteksi posisi dan jumlah separator titik vs koma. |
| **Salah Nilai saat Scroll Mouse** | Fitur wheel bawaan AutoNumeric tanpa sengaja menaikkan/menurunkan angka | Setel opsi `modifyValueOnWheel: false`. |

---

## 4. Checklist Kepatuhan QA Tester
Sebelum menyetujui rilis modul yang memuat input angka:
- [ ] Seluruh input nominal/harga menggunakan `<input type="text" class="... input-currency">`.
- [ ] AutoNumeric terpasang dan menampilkan 2 angka desimal (`1.250.000,00`).
- [ ] Pengujian nilai kosong, nol (`0,00`), angka besar (`1.000.000.000,00`), dan nilai desimal ganjil (`15.432,75`) tersimpan sempurna di database.
- [ ] Tidak ada galat JavaScript atau peringatan pada konsol browser.
- [ ] Tampilan di DataTables, format Ekspor Excel, dan PDF tercetak konsisten 2 angka desimal.
