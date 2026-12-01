---
name: security-report-generator
description: >-
  Generate professional vulnerability assessment reports, executive summaries,
  CVSS v3.1 scoring, remediation action plans, and structured JSON output for
  security audits of web applications and APIs.
---

# Security Report Generator (`security-report-generator`)

Skill ini digunakan untuk mengompilasi seluruh temuan audit keamanan menjadi **Laporan Audit Keamanan Profesional (Security Vulnerability & Assessment Report)**, lengkap dengan ringkasan eksekutif untuk manajemen, analisis teknis mendalam, penilaian skor keparahan standar **CVSS v3.1**, patch perbaikan berbasis diff, dan rencana aksi remediasi berprioritas.

---

## 1. Lingkup Laporan & Format Output

- **Prioritas**: `P1 (High)`
- **Target Pembaca**:
  - *Executive Stakeholders / CTO / Product Managers* (membutuhkan ringkasan risiko bisnis, skor postur keamanan, dan timeline tindakan).
  - *Software Engineers / DevOps* (membutuhkan nomor baris file yang terdampak, langkah reproduksi (PoC), dan kode patch siap pakai).
- **Format Output yang Didukung**:
  1. **Markdown Report (`SECURITY_AUDIT_REPORT.md`)**: Format lengkap untuk repositori dan GitHub/GitLab Pull Requests.
  2. **JSON Data Schema (`security-audit.json`)**: Format terstruktur untuk integrasi dengan pipeline CI/CD atau dashboard metrik keamanan.

---

## 2. Struktur Standar Dokumen Laporan

Setiap laporan audit keamanan wajib memuat 5 bab utama berikut:

1. **Ringkasan Eksekutif (Executive Summary)**
   - Pernyataan ruang lingkup audit (aplikasi, framework, tanggal audit).
   - Postur keamanan umum (*Overall Security Posture*).
   - Ringkasan statistik temuan berdasarkan tingkat keparahan (P0 / P1 / P2 / P3).
2. **Matriks Inventarisasi Kerentanan (Vulnerability Summary Table)**
   - Tabel ringkas berisi ID Temuan, Nama Celah, Kategori CWE/OWASP, CVSS Base Score, Prioritas, dan Status.
3. **Analisis Teknis Detail Temuan (Detailed Technical Findings)**
   - Rincian per temuan (Deskripsi, Bukti Kerentanan, Dampak Bisnis, Langkah Reproduksi, Patch Unified Diff, dan Referensi).
4. **Rencana Aksi & Roadmap Remediasi (Prioritized Action Plan)**
   - Langkah cepat P0 (24–48 jam).
   - Tindakan menengah P1 (1–2 minggu).
   - Pengerasan arsitektur P2/P3.
5. **Metodologi & Batasan Pengujian (Methodology & Scope Limitations)**

---

## 3. Template Detail Temuan (Finding Template)

Gunakan format standar berikut untuk setiap temuan individual:

```markdown
### [SEC-001] Insecure Direct Object Reference (IDOR) pada Mutasi Profil Pengguna

- **Tingkat Keparahan**: `Critical (P0)`
- **CVSS v3.1 Score**: `9.1` (`CVSS:3.1/AV:N/AC:L/PR:L/UI:N/S:C/C:H/I:H/A:N`)
- **Klasifikasi**: CWE-639 (Authorization Bypass Through User-Controlled Key) | OWASP A01:2021
- **Komponen Terdampak**: `app/Http/Controllers/UserProfileController.php:34`
- **Metode / Rute**: `POST /api/v1/profile/{id}`

#### 1. Deskripsi & Akar Masalah
Endpoint memperbarui profil pengguna menerima parameter `{id}` langsung dari URI tanpa memverifikasi apakah `{id}` tersebut sesuai dengan ID pengguna yang sedang terotentikasi (`auth()->id()`). Hal ini memungkinkan pengguna biasa memanipulasi profil pengguna lain, termasuk mengganti email dan nomor telepon.

#### 2. Bukti Kerentanan (Proof of Concept)
Request HTTP berikut berhasil mengubah profil milik user ID 2 menggunakan token milik user ID 5:
```http
POST /api/v1/profile/2 HTTP/1.1
Host: api.example.com
Authorization: Bearer eyJhbGciOi...
Content-Type: application/json

{
    "email": "attacker@evil.com",
    "name": "Hacked User"
}
```

#### 3. Rekomendasi Patch (Unified Diff)
```diff
--- a/app/Http/Controllers/UserProfileController.php
+++ b/app/Http/Controllers/UserProfileController.php
@@ -32,7 +32,9 @@ class UserProfileController extends Controller
-    public function update(Request $request, $id)
+    public function update(Request $request, User $user)
     {
-        $target = User::findOrFail($id);
-        $target->update($request->all());
+        $this->authorize('update', $user);
+        $validated = $request->validate([
+            'name' => 'required|string|max:100',
+            'email' => 'required|email|unique:users,email,' . $user->id
+        ]);
+        $user->update($validated);
         return response()->json($user);
     }
```

#### 4. Langkah Verifikasi
1. Login sebagai User A (ID: 5).
2. Kirim permintaan update ke `/api/v1/profile/2`.
3. Verifikasi bahwa server mengembalikan status code `403 Forbidden`.
```

---

## 4. Format Ekspor JSON Standar (`security-audit.json`)

Untuk integrasi CI/CD otomatis, sediakan format output terstruktur:

```json
{
  "audit_metadata": {
    "target": "Aplikasi Web Laravel E-Commerce",
    "audit_date": "2026-11-16",
    "auditor": "Antigravity Security Suite",
    "overall_risk_score": "High"
  },
  "summary": {
    "total_vulnerabilities": 5,
    "breakdown": {
      "P0_critical": 2,
      "P1_high": 2,
      "P2_medium": 1,
      "P3_low": 0
    }
  },
  "findings": [
    {
      "id": "SEC-001",
      "title": "SQL Injection in User Search Filter",
      "priority": "P0",
      "severity": "Critical",
      "cvss_score": 9.8,
      "cwe": "CWE-89",
      "owasp_category": "A03:2021-Injection",
      "file": "app/Http/Controllers/SearchController.php",
      "line": 42,
      "remediation_status": "Patch Proposed"
    }
  ]
}
```

---

## 5. Checklist Verifikasi Laporan Keamanan

- [ ] Laporan memuat Ringkasan Eksekutif yang jelas dan dapat dipahami pimpinan bisnis.
- [ ] Setiap temuan memiliki skor prioritas (`P0` / `P1` / `P2` / `P3`) dan CVSS score yang akurat.
- [ ] Nomor file dan baris kode yang terdampak dicantumkan secara presisi.
- [ ] Disediakan potongan kode diff yang minimalis dan siap diuji oleh developer.
- [ ] Disediakan skenario pengujian/verifikasi agar QA dapat memastikan bug telah teratasi.
- [ ] Roadmap tindakan dipilah berdasarkan timeline penyelesaian yang realistis.
