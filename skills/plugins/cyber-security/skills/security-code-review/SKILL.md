---
name: security-code-review
description: >-
  Systematic security code review methodology, source-to-sink taint analysis,
  vulnerability triage, and generation of minimal, backwards-compatible, automated
  security patches for PHP and Laravel codebases.
---

# Security Code Review & Automated Patching (`security-code-review`)

Skill ini digunakan untuk memandu proses **Security Code Review (Peninjauan Kode Keamanan)** komprehensif dari awal hingga akhir (*Source-to-Sink Taint Analysis*), klasifikasi keparahan kerentanan, dan perumusan **Patch Keamanan Otomatis** yang minimalis, aman (*fail-closed*), dan tidak merusak kompatibilitas fitur (*non-breaking*).

---

## 1. Lingkup Audit & Prioritas

- **Prioritas**: `P0 (Critical)`
- **Tujuan Utama**:
  - Melakukan analisis statis terstruktur terhadap Pull Request (PR), perubahan git diff, atau repositori utuh.
  - Menemukan akar penyebab (*root cause*) celah keamanan sebelum mencapai production.
  - Memberikan rekomendasi perbaikan berbasis kode langsung (*actionable diff patch*).
  - Memastikan setiap patch mengikuti prinsip *Defense-in-Depth* dan dilengkapi skenario uji regresi (*regression test*).

---

## 2. Metodologi Review 5-Fase (The 5-Phase Review Framework)

```
[Fase 1: Pemetaan Permukaan Serangan (Attack Surface)]
       │
       ▼
[Fase 2: Taint Analysis (Source -> Transform -> Sink)]
       │
       ▼
[Fase 3: Triase & Klasifikasi Keparahan (CWE / CVSS / Prioritas)]
       │
       ▼
[Fase 4: Rekayasa Patch Keamanan (Defense-in-Depth Patch)]
       │
       ▼
[Fase 5: Verifikasi Patch & Regression Testing]
```

---

### Fase 1: Pemetaan Permukaan Serangan (Attack Surface Mapping)
1. **Entry Points**:
   - Web Routes: `routes/web.php`, `routes/api.php`, file skrip publik (`index.php`, `login.php`).
   - Background Jobs: Queue listeners, CLI artisan commands (`app/Console/Commands/`).
   - Webhook Receivers: Endpoint pembayaran, callback OAuth, notifikasi SMS/Email.
2. **Data Ingestion Sources**:
   - `$_GET`, `$_POST`, `$_FILES`, `$_COOKIE`, `$_SERVER`
   - Laravel `$request->input()`, `$request->query()`, `$request->file()`, `$request->route()`
   - Payload JSON dari raw stream: `file_get_contents('php://input')`

---

### Fase 2: Taint Analysis (Source-to-Sink Tracing)
Lacak aliran data dari **Source (Sumber Tidak Tepercaya)** menuju **Sink (Titik Eksekusi Rawan)**:

1. **SQL Sinks**: `query()`, `exec()`, `DB::raw()`, `whereRaw()`, `orderByRaw()`.
2. **HTML/Rendering Sinks**: `echo`, `print`, `{!! ... !!}`, `innerHTML`, `document.write`.
3. **Execution Sinks**: `eval()`, `exec()`, `shell_exec()`, `system()`, `passthru()`.
4. **Filesystem Sinks**: `include`, `require`, `file_get_contents()`, `move_uploaded_file()`, `unlink()`, `Storage::put()`.
5. **Network/SSRF Sinks**: `curl_exec()`, `file_get_contents($url)`, `Http::get($url)`.

**Pertanyaan Kunci**: *Apakah ada sanitasi, validasi schema, atau parameterized binding yang andal di antara Source dan Sink?*

---

### Fase 3: Triase & Klasifikasi Keparahan

Gunakan matriks prioritas standar:

| Tingkat Keparahan | Prioritas | Dampak Bisnis & Kriteria Eksploitasi |
| :--- | :--- | :--- |
| **Critical** | `P0` | Remote Code Execution (RCE), SQL Injection langsung, Authentication Bypass, IDOR data rahasia massal. Wajib di-patch segera! |
| **High** | `P1` | Stored XSS, SSRF internal network, File Upload Webshell, CSRF mutasi krusial (transfer dana / ubah password). |
| **Medium** | `P2` | Reflected XSS, Kurang Rate Limiting pada search, Information Disclosure (Stack trace / PHP version). |
| **Low / Info** | `P3` | Missing Security Headers non-kritis, Cookie SameSite Lax vs Strict, Best Practice Hardening. |

---

### Fase 4: Rekayasa Patch Keamanan (Patch Engineering Rules)

Saat membuat patch keamanan, patuhi 4 aturan wajib:

1. **Minimal Diff**: Ubah sesedikit mungkin baris kode. Jangan melakukan refactoring arsitektur besar-besaran saat menerapkan security fix.
2. **Defense-in-Depth**: Terapkan pengamanan berlapis (Validasi tipe data di awal + Parameterized query di sink + Sanitasi output).
3. **Fail-Closed**: Jika terjadi kondisi anomali atau kegagalan validasi, aplikasi harus berhenti dan menolak akses (*deny by default*).
4. **Non-Breaking**: Pertahankan kontrak API, tipe return, dan fungsionalitas bagi pengguna yang sah.

---

### Fase 5: Format Standar Patch Keamanan (Unified Diff Format)

Setiap temuan harus menghasilkan format perbaikan yang dapat langsung diterapkan:

```diff
--- a/app/Http/Controllers/ReportController.php
+++ b/app/Http/Controllers/ReportController.php
@@ -18,7 +18,10 @@ public function generateReport(Request $request)
-    $startDate = $request->input('start_date');
-    $results = DB::select("SELECT * FROM sales WHERE created_at >= '$startDate'");
+    $validated = $request->validate([
+        'start_date' => 'required|date_format:Y-m-d'
+    ]);
+    $results = DB::select("SELECT * FROM sales WHERE created_at >= ?", [$validated['start_date']]);
     
     return view('reports.sales', compact('results'));
 }
```

---

## 3. Checklist Eksekusi Review Kode

- [ ] Memetakan semua file yang dimodifikasi dalam commit atau PR.
- [ ] Memverifikasi integritas kontrol akses (Auth & RBAC) pada rute dan controller baru.
- [ ] Memastikan tidak ada rahasia, API key, atau kredensial yang di-commit ke Git.
- [ ] Memastikan seluruh input divalidasi dengan whitelist schema (FormRequest).
- [ ] Memastikan seluruh operasi database menggunakan prepared statements / Eloquent builder.
- [ ] Memastikan seluruh output di-escape sesuai konteks (Blade `{{ }}` / `htmlspecialchars`).
- [ ] Menyiapkan unit test / regression test yang membuktikan kerentanan telah tertutup.
