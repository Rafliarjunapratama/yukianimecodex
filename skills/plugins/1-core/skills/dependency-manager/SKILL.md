---
name: dependency-manager
description: >-
  Audit, update, and manage third-party packages, licenses, security vulnerabilities,
  deprecations, and version constraints in Composer (composer.json) and NPM (package.json).
---

# Dependency & Package Manager (`dependency-manager`)

Skill ini digunakan untuk mengaudit kesehatan paket pihak ketiga (*third-party dependencies*), mengidentifikasi kerentanan keamanan (CVE), mengelola batasan versi (*version constraints*), memeriksa kepatuhan lisensi (*license compliance*), dan memandu proses pembaruan dependensi (*upgrade roadmap*) pada ekosistem **Composer** (PHP) dan **NPM/Yarn** (JavaScript/TypeScript).

---

## 1. Tujuan Utama & Kapabilitas

- **Audit Kerentanan (Security CVE Auditing)**: Mendeteksi paket usang yang memiliki celah keamanan publik yang diketahui.
- **Pemeriksaan Paket Terlantar (Abandonware Check)**: Menemukan dependensi yang sudah tidak dipelihara lagi oleh pemiliknya.
- **Manajemen Batasan Versi (SemVer)**: Mengatur simbol versi (`^`, `~`, `*`) agar tidak menimbulkan *breaking changes* tak terduga.
- **Integritas Lockfile**: Memastikan `composer.lock` dan `package-lock.json` selalu sinkron dengan berkas manifest.
- **Kepatuhan Lisensi**: Mencegah masuknya lisensi copyleft agresif (seperti GPLv3) ke dalam proyek komersial tertutup tanpa izin.

---

## 2. Alur Kerja Pemeriksaan Dependensi

### Langkah 1: Audit Keamanan Otomatis
Jalankan perintah audit resmi untuk memindai database kerentanan keamanan:

```bash
# Untuk PHP (Composer)
composer audit

# Untuk Node.js / Frontend (NPM)
npm audit
```

### Langkah 2: Evaluasi Pembaruan Paket
Periksa paket mana saja yang memiliki versi baru:

```bash
# Melihat daftar paket yang dapat diperbarui (outdated)
composer outdated --direct

# Melihat paket NPM yang outdated
npm outdated
```

Klasifikasi pembaruan berdasarkan Semantic Versioning (`MAJOR.MINOR.PATCH`):
- **PATCH (x.x.1 -> x.x.2)**: Perbaikan bug aman, lakukan update secara berkala.
- **MINOR (x.1.0 -> x.2.0)**: Penambahan fitur backwards-compatible, uji fitur terkait.
- **MAJOR (1.0.0 -> 2.0.0)**: *Breaking changes*, wajib membaca panduan migrasi (*Upgrade Guide*).

---

## 3. Strategi Pengelolaan Batasan Versi (Composer & NPM)

| Simbol Batasan | Contoh | Arti & Batas Pembaruan | Rekomendasi |
| :--- | :--- | :--- | :--- |
| **Caret (`^`)** | `^9.2.0` | `>= 9.2.0` dan `< 10.0.0` (Menerima Minor & Patch) | Standar untuk pustaka stabil |
| **Tilde (`~`)** | `~9.2.0` | `>= 9.2.0` dan `< 9.3.0` (Hanya menerima Patch) | Cocok untuk dependensi sensitif |
| **Strict Pin** | `9.2.0` | Persis versi 9.2.0 | Digunakan jika terjadi bug spesifik di versi lain |
| **Wildcard (`*`)** | `*` atau `dev-master` | Mengambil versi terbaru apapun | **Dilarang keras di production** |

---

## 4. Analisis Lisensi Paket (License Compliance)

Verifikasi bahwa semua paket yang diimpor memiliki lisensi yang kompatibel dengan model bisnis aplikasi:

| Jenis Lisensi | Contoh Lisensi | Kompatibilitas untuk Closed-Source / SaaS |
| :--- | :--- | :--- |
| **Permissive** | MIT, Apache-2.0, BSD-2/3-Clause, ISC | **Aman Digunakan**: Boleh dipakai secara komersial dan tertutup. |
| **Weak Copyleft** | LGPL, MPL-2.0 | **Hati-hati**: Modifikasi pada library wajib dibuka kembali. |
| **Strong Copyleft** | GPL-2.0, GPL-3.0, AGPL-3.0 | **Risiko Tinggi**: Dapat mewajibkan seluruh source code proyek menjadi open-source. |

Perintah untuk memeriksa daftar lisensi Composer:
```bash
composer licenses
```

---

## 5. Checklist Verifikasi Manajemen Dependensi

- [ ] Perintah `composer audit` dan `npm audit` berjalan tanpa temuan celah keamanan kritis (*High/Critical*).
- [ ] Berkas `composer.lock` dan `package-lock.json` di-commit ke repositori Git.
- [ ] Tidak ada paket yang menggunakan batasan versi liar (`*` atau `dev-master`).
- [ ] Paket yang ditinggalkan (*abandoned*) telah diganti dengan alternatif modern.
- [ ] Seluruh lisensi paket pihak ketiga kompatibel dengan lisensi proyek.
- [ ] Pengujian menyeluruh (*test suite*) dijalankan setelah setiap proses pembaruan paket.
