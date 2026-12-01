---
name: feature-planner
description: >-
  Transform user feature requests, user stories, or requirements into concrete,
  actionable, phased technical implementation plans with risk analysis and verification criteria.
---

# Feature Implementation Planner (`feature-planner`)

Skill ini digunakan untuk mengubah ide fitur mentah, kebutuhan bisnis, tiket tugas (*user story*), atau permintaan pengguna menjadi **Rencana Implementasi Teknis (Technical Implementation Plan)** yang terstruktur, bertahap, minim risiko regresi, dan siap dieksekusi langkah demi langkah.

---

## 1. Tujuan Utama & Kapabilitas

- **Dekomposisi Kebutuhan**: Membedah permintaan besar menjadi komponen-komponen teknis yang terukur (Skema DB, Logika Bisnis, Routing/Controller, Antarmuka, dan Pengujian).
- **Analisis Dampak (Impact Analysis)**: Mengidentifikasi bagian kode mana yang akan terpengaruh atau berisiko *breaking change*.
- **Penyusunan Roadmap Bertahap**: Membagi pekerjaan ke dalam fase berurutan yang logis (Database -> Core Domain -> API/Controller -> Frontend -> Testing).
- **Definisi Kriteria Selesai (Acceptance Criteria)**: Menyediakan kriteria verifikasi yang jelas menggunakan format *Given-When-Then*.

---

## 2. Alur Kerja Perencanaan Fitur (The 5-Phase Planning)

```
[Fase 1: Analisis Kebutuhan & Acceptance Criteria]
       │
       ▼
[Fase 2: Perubahan Skema Basis Data & Migrasi]
       │
       ▼
[Fase 3: Lapisan Logika Bisnis (Services & Domain)]
       │
       ▼
[Fase 4: Lapisan Akses (Routes, Controllers, Validation, UI)]
       │
       ▼
[Fase 5: Skenario Pengujian (Unit, Feature, Edge Cases)]
```

---

## 3. Template Dokumen Spesifikasi Fitur

Gunakan template ini untuk memproduksi rencana kerja teknis yang komprehensif:

```markdown
# Feature Implementation Plan: [Nama Fitur]

## 1. Ringkasan & Kebutuhan Bisnis
- **Deskripsi Fitur**: Penjelasan singkat apa yang ingin dicapai dan nilai bisnisnya.
- **Pengguna Target**: Siapa yang menggunakan fitur ini (misal: Admin, Customer, Guest).
- **Acceptance Criteria**:
  - *Given*: Pengguna memiliki role 'customer' dan keranjang tidak kosong.
  - *When*: Pengguna menekan tombol "Bayar Sekarang" dengan saldo mencukupi.
  - *Then*: Pesanan terbuat dengan status 'PAID' dan stok produk berkurang.

## 2. Analisis Dampak & Berkas Terdampak
- **Berkas Baru yang Akan Dibuat**:
  - `database/migrations/xxxx_xx_xx_create_subscriptions_table.php`
  - `app/Http/Requests/StoreSubscriptionRequest.php`
  - `app/Services/SubscriptionService.php`
  - `app/Http/Controllers/SubscriptionController.php`
- **Berkas yang Dimodifikasi**:
  - `app/Models/User.php` (menambahkan relasi `subscriptions()`)
  - `routes/api.php` (mendaftarkan rute subscription baru)
- **Potensi Risiko**:
  - Migrasi menambahkan foreign key baru (butuh backup DB jika tabel besar).

## 3. Langkah Implementasi Bertahap

### Tahap 1: Desain Skema Basis Data
1. Buat migration baru:
   - Kolom: `id`, `user_id`, `plan_id`, `starts_at`, `ends_at`, `status`.
   - Foreign key constraint dengan `cascadeOnDelete()`.
   - Index pada `['user_id', 'status']`.
2. Update Model Eloquent: Definisikan relasi, cast tanggal (`starts_at => datetime`), dan status enum.

### Tahap 2: Lapisan Logika Bisnis & Validasi
1. Buat `StoreSubscriptionRequest` untuk validasi parameter (cek ketersediaan plan, tanggal valid).
2. Buat `SubscriptionService` untuk mengenkapsulasi transaksi:
   - Gunakan `DB::transaction()` untuk menjamin integritas data pembayaran dan aktivasi paket.
   - Trigger event `SubscriptionCreated`.

### Tahap 3: Controller & Routing
1. Definisikan endpoint di `routes/api.php`:
   - `POST /api/v1/subscriptions` (dilindungi middleware `auth:sanctum`).
2. Implementasikan controller method yang bersih (*thin controller*).
3. Buat `SubscriptionResource` untuk format respon JSON yang aman.

### Tahap 4: Pengujian & Verifikasi
1. Tulis automated Feature Test (`tests/Feature/SubscriptionTest.php`):
   - Test 1: User belum login mengembalikan 401 Unauthorized.
   - Test 2: Input tidak valid mengembalikan 422 Unprocessable Entity.
   - Test 3: Alur sukses mengembalikan 201 Created dan record tercatat di DB.
   - Test 4: Memastikan stok atau saldo user terpotong dengan benar.
```

---

## 4. Checklist Kualitas Rencana Fitur

- [ ] Seluruh kriteria penerimaan (*acceptance criteria*) tertulis secara spesifik.
- [ ] Dampak terhadap kode lama (*regression risk*) telah dianalisis.
- [ ] Perubahan skema database telah memperhitungkan indexing dan integritas referensial.
- [ ] Validasi input telah direncanakan sebelum menyentuh lapisan database.
- [ ] Kontrak respon (JSON schema / View variables) telah didefinisikan.
- [ ] Skenario pengujian kegagalan (*negative testing* & *edge cases*) telah dimasukkan.
