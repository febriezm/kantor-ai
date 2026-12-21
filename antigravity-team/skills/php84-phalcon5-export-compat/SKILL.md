---
name: php84-phalcon5-export-compat
description: Panduan standar lintas proyek untuk kompatibilitas ekspor dokumen (FPDF, PhpSpreadsheet, PHPWord) serta normalisasi angka campuran pada lingkungan PHP 8.4 dan Phalcon 5.
author: "valdo <rivaldo.dodo2306@gmail.com>"
created_at: "2026-12-16 13:12:00"
---

# Kompatibilitas Ekspor Dokumen & Helper Angka pada PHP 8.4 + Phalcon 5

Gunakan panduan ini setiap kali memelihara, membuat, atau men-debug laporan PDF (`FPDF`), Excel (`PhpSpreadsheet`), dokumen Word (`PHPWord`), maupun helper konversi angka pada PHP 8.4.

---

## 1. Perbaikan `FPDF` pada PHP 8.4 (`Cell()` Layout Shift & Deprecation)
Pada PHP 8.4, kode legacy laporan sering mengirim string `'L'`, `'R'`, atau `'LR'` ke parameter ke-5 `$ln` pada `$pdf->Cell($w, $h, $txt, $border, $ln, ...)`, atau melempar tipe `null` yang menyebabkan posisi baris turun berantakan / error.

**Pola wajib pada `FPDF::Cell()` (dan wrapper `newFpdf`)**:
1. Tambahkan atribut `#[\AllowDynamicProperties]` pada deklarasi class FPDF bila masih memakai properti dinamis.
2. Normalisasi parameter `$w`, `$h`, `$txt`, dan terutama `$ln` di awal `Cell()`:
   ```php
   $txt = (string) $txt;
   $w = is_numeric($w) ? (float) $w : 0.0;
   $h = is_numeric($h) ? (float) $h : 0.0;
   if (is_bool($ln)) {
       $ln = (int) $ln;
   } elseif (is_numeric($ln)) {
       $ln = (int) $ln;
   } else {
       $ln = 0;
   }
   ```
3. Lindungi perataan `'J'` (*justify*) dari `DivisionByZeroError` ketika teks tidak mengandung spasi:
   ```php
   $spaceCount = substr_count($txt, ' ');
   $this->ws = ($spaceCount > 0) ? ($wmax - $this->GetStringWidth($txt)) / $spaceCount : 0;
   ```
4. Pastikan `_escape($s)` melakukan cast `(string) $s` sebelum `str_replace()`.

---

## 2. Migrasi `PHPExcel` ke `PhpSpreadsheet`
Method `Worksheet::setCellValueByColumnAndRow()` dihapus di PhpSpreadsheet versi baru (`2.x+` / `3.x+`).

**Pola wajib di wrapper Excel (`HelperExcel` / `HelperExcelOld`)**:
- Gunakan koordinat sel (`A1`, `B2`) via `setCellValue()` atau fallback aman:
  ```php
  $colAlpha = self::num2alpha($posCol);
  $cellCoord = $colAlpha . $currentRow;

  if (method_exists($sheetObj, 'setCellValueByColumnAndRow')) {
      $sheetObj->setCellValueByColumnAndRow($posCol, $currentRow, $value);
  } else {
      $sheetObj->setCellValue($cellCoord, $value);
  }
  ```

---

## 3. `PHPWord` (`.docx`) Kompatibel Semua Versi Microsoft Word
Mengandalkan `\PhpOffice\PhpWord\Shared\Html::addHtml()` rentan menghasilkan tag HTML tidak ter-render pada sebagian versi Word, sedangkan teks mentah dengan `&` atau `\n` dapat membuat dokumen gagal dibuka (*unreadable content*).

**Pola wajib pembuatan dokumen `.docx` resmi**:
1. Aktifkan escaping XML **sebelum** membuat objek `PhpWord`:
   ```php
   \PhpOffice\PhpWord\Settings::setOutputEscapingEnabled(true);
   ```
2. Susun layout menggunakan API native (`$section->addTable()`, `$cell->addText()`, style eksplisit `twips`), hindari `addHtml()` mentah untuk tabel/kop resmi.
3. Pecah teks multi-baris (`\n`) menjadi pemanggilan `addText()` terpisah per baris di dalam cell yang sama, karena `\n` di dalam satu node `<w:t>` tidak selalu dirender sebagai baris baru oleh semua versi Word.

---

## 4. Normalisasi Angka Tipe Campuran (`clean_number()` / `convertToNumber()`)
Di PHP 8.4 dan payload campuran DB/AJAX, helper konversi angka kerap menerima `int`/`float` murni (misal `1250000.5`) sekaligus string format Indonesia (`"1.250.000,50"`).

**Wajib periksa tipe numerik asli terlebih dahulu**:
```php
private function cleanNumber($value): float
{
    if ($value === null || $value === '') {
        return 0.0;
    }
    if (is_int($value) || is_float($value)) {
        return (float) $value;
    }
    $str = trim((string) $value);
    if (str_contains($str, ',')) {
        $str = str_replace('.', '', $str);
        $str = str_replace(',', '.', $str);
    }
    $cleaned = preg_replace('/[^0-9.\-]/', '', $str);
    return is_numeric($cleaned) ? (float) $cleaned : 0.0;
}
```
> Jangan langsung men-`str_replace('.', '', (string) $value)` sebelum mengecek `is_int` / `is_float` atau keberadaan koma `,`, karena titik desimal pada `float` (`1500.50`) akan hilang dan menjadi `150050`.
