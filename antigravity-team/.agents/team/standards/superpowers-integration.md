# Integrasi Superpowers Skills dalam Tim Development

Dokumen ini menetapkan bagaimana keahlian terstandarisasi (**Superpowers Skills**) diintegrasikan ke dalam alur kerja 5 peran tim development pada proyek PHP Phalcon.

---

## 1. Matriks Alokasi Superpowers per Peran

| Peran Tim | Superpowers Skills yang Wajib Digunakan | Kapan & Bagaimana Digunakan |
| :--- | :--- | :--- |
| **Technical BA / Interviewer** | `brainstorming`<br>`writing-plans` | Digunakan saat sesi wawancara awal dengan PM. Menggali batasan in/out-of-scope, alternatif pendekatan, dan memecah kebutuhan menjadi dokumen PRD & Task Breakdown terstruktur. |
| **System & DB Architect** | `brainstorming`<br>`writing-plans` | Digunakan untuk merancang arsitektur modul Phalcon, relasi tabel PHQL, indexing, dan evaluasi trade-off (ADR - Architectural Decision Record). |
| **Programmer** | `test-driven-development`<br>`executing-plans`<br>`receiving-code-review` | Menerapkan siklus TDD (Red-Green-Refactor) pada logika PHP Phalcon. Mengeksekusi rencana per langkah tanpa loncat-loncat, dan menerima feedback review secara objektif. |
| **QA / Tester** | `verification-before-completion`<br>`systematic-debugging` | **Wajib**: Tidak boleh menyatakan fitur lolos tanpa bukti (*evidence*) eksekusi test nyata. Menggunakan `systematic-debugging` jika ditemukan kegagalan test atau console error pada Playwright. |
| **Project Manager / Orchestrator** | `subagent-driven-development`<br>`dispatching-parallel-agents`<br>`requesting-code-review` | Mendispatch subagent secara paralel untuk tugas-tugas independen, melakukan review lintas peran, dan mengontrol approval gate. |
| **Technical Writer** | `writing-plans` | Menyusun outline dan struktur SDD serta User Manual Guide sebelum menulis dokumentasi lengkap pasca-UAT PM. |

---

## 2. Alur Operasional Step-by-Step dengan Superpowers

```mermaid
flowchart TD
    PM["Project Manager (User)"] -->|"Ide / Fitur Baru"| BA["1. Technical BA\n(Skill: brainstorming & writing-plans)"]
    BA -->|"Spesifikasi Disetujui"| Orchestrator["2. Orchestrator\n(Skill: dispatching-parallel-agents)"]
    
    subgraph Simultan ["Eksekusi Paralel"]
        Orchestrator -->|"Desain Skema & API Contract"| Arch["3. DB/System Architect\n(Skill: writing-plans)"]
        Orchestrator -->|"Implementasi Logic (TDD)"| Dev["4. Programmer\n(Skill: test-driven-development)"]
        Orchestrator -->|"Test Suites & Mock Data"| QA["5. QA Tester\n(Skill: verification-before-completion)"]
    end

    Dev -->|"Pull Request & Review"| Review["6. Code Review\n(Skill: requesting & receiving-code-review)"]
    Review -->|"Validasi Suite Lolos"| QA_E2E["7. QA Playwright Browser Test\n(Zero console error/warning)"]
    QA_E2E -->|"Approval Gate"| PM_UAT["8. PM Manual Browser UAT"]
    
    PM_UAT -->|"Jika Ada Koreksi"| Debug["9. Systematic Debugging\n(Skill: systematic-debugging)"]
    Debug --> Dev
    
    PM_UAT -->|"Sign-off Sukses"| TW["10. Technical Writer\n(Penyusunan Manual Guide & SDD)"]
```

---

## 3. Aturan Baku Disiplin Superpowers (*Enforcement Rules*)

1. **Evidence Before Assertions (`verification-before-completion`)**:
   - QA/Tester atau Programmer dilarang keras mengklaim "pengujian sukses" atau "kode selesai" tanpa menjalankan command nyata (`phpunit`, `codecept run`, atau `playwright test`) dan melampirkan log outputnya.
2. **Disiplin TDD (`test-driven-development`)**:
   - Untuk setiap bugfix atau fitur baru, test harus dibuat terlebih dahulu (kondisi fail/Red), baru kemudian koding implementasi dibuat sampai lolos (Green), lalu refactor.
3. **Penyelidikan Terstruktur (`systematic-debugging`)**:
   - Saat Playwright mendeteksi `console.error` atau `console.warn`, tim dilarang menebak-nebak (*guess-and-check*). Harus mencari root cause melalui log, mereproduksi secara konsisten, lalu memperbaiki akar masalahnya.
4. **Isolasi Tugas Simultan (`dispatching-parallel-agents`)**:
   - Setiap subagent yang berjalan bersamaan hanya memodifikasi domain/modul miliknya sendiri untuk mencegah konflik kode.
