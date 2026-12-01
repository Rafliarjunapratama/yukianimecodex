---
name: project-analyzer
description: >-
  Analyze entire project source code structures, detect frameworks, entry points,
  technology stack, routing models, business domains, and overall application execution flow.
---

# Project Analyzer (`project-analyzer`)

Skill ini digunakan untuk membaca, menganalisis, dan memetakan struktur arsitektur seluruh proyek dari akar (*root*), mengenali tumpukan teknologi (*technology stack*), alur eksekusi aplikasi (*request lifecycle*), serta domain bisnis yang dijalankan.

---

## 1. Tujuan Utama & Kapabilitas

- **Memahami Arsitektur Proyek**: Mengidentifikasi apakah aplikasi menggunakan arsitektur Monolith, Modular Monolith, Microservices, atau Serverless.
- **Deteksi Teknologi & Framework**: Mengenali versi bahasa (PHP 7/8, Node.js, Python), framework (Laravel, Symfony, Express, React, Vue), database, dan message broker.
- **Pemetaan Siklus Hidup Request (Request Lifecycle)**: Melacak alur dari titik masuk (*entry point*) -> router -> middleware -> controller -> business service -> database/output.
- **Analisis Konvensi & Pola**: Mengidentifikasi standar penamaan file, struktur direktori, dan pola desain yang sudah digunakan dalam proyek.

---

## 2. Metodologi Analisis Proyek Multi-Tahap

```
[Tahap 1: Inspeksi Manifest & Konfigurasi]
       │
       ▼
[Tahap 2: Pemindaian Pohon Direktori (Directory Tree)]
       │
       ▼
[Tahap 3: Pemetaan Entry Points & Routing]
       │
       ▼
[Tahap 4: Identifikasi Domain Bisnis & Lapisan Data]
       │
       ▼
[Tahap 5: Sintesis Dossier Proyek (Project Summary Dossier)]
```

---

### Tahap 1: Inspeksi Manifest & Konfigurasi
Langkah awal untuk mengenali ekosistem proyek:

1. **Backend Manifest**:
   - `composer.json`: Membaca dependensi utama (Laravel framework version, ORM, HTTP client, auth packages).
   - `package.json`: Membaca runtime frontend/backend (Node, Next.js, Vite, Tailwind, dll.).
2. **Environment & Deployment Config**:
   - `.env.example`: Mengidentifikasi koneksi database (MySQL, PostgreSQL, SQLite), driver session, redis/cache, queue worker, dan layanan pihak ketiga (Stripe, AWS S3, Mailgun).
   - `docker-compose.yml` / `Dockerfile`: Mengidentifikasi infrastruktur lokal pendukung (Redis container, database container, Mailpit).

---

### Tahap 2: Pemindaian Struktur Direktori

Karakteristik struktur umum yang perlu dikenali:

| Pola Direktori | Karakteristik Arsitektur |
| :--- | :--- |
| `app/Http/Controllers`, `app/Models`, `resources/views` | **Laravel Standard MVC Monolith** |
| `src/Domain`, `src/Application`, `src/Infrastructure` | **Domain-Driven Design (DDD) / Clean Architecture** |
| `modules/`, `packages/`, `apps/` | **Modular Monolith atau Monorepo** |
| `api/`, `client/`, `frontend/`, `backend/` | **Decoupled Architecture (Separate Frontend & Backend)** |
| `public/index.php`, `config/`, `functions.php` | **PHP Native / Legacy Procedural App** |

---

### Tahap 3: Pemetaan Alur Eksekusi (Request Lifecycle)

Lacak bagaimana satu permintaan diproses oleh aplikasi:
1. **Titik Masuk (Entry Point)**: `public/index.php` -> Bootstrapping kernel HTTP.
2. **Routing Layer**:
   - Periksa `routes/web.php` (Stateful session, web views, CSRF protected).
   - Periksa `routes/api.php` (Stateless token, rate limited, JSON responses).
3. **Middleware Pipeline**:
   - Autentikasi (`auth`, `auth:sanctum`), CORS, rate limiting (`throttle`), localization.
4. **Processing & Controller Layer**:
   - Controller tipis (*Thin Controller*) mendelegasikan ke Service/Action, atau Controller tebal (*Fat Controller*) memuat query SQL langsung.
5. **Data Persistence**:
   - Eloquent Models, Doctrine Entities, atau Data Access Objects (DAO).

---

## 3. Template Output Dossier Proyek

Gunakan format standar berikut saat menghasilkan laporan analisis proyek:

```markdown
# Project Analysis Dossier: [Nama Proyek]

## 1. Identifikasi Teknologi & Framework
- **Bahasa Utama**: PHP 8.2+
- **Framework Backend**: Laravel 11.x
- **Frontend Layer**: Blade + Alpine.js + TailwindCSS (atau Inertia / React)
- **Database Utama**: MySQL 8.0 (ORM: Eloquent)
- **Cache & Queue**: Redis (Queues via Laravel Horizon)
- **Autentikasi**: Laravel Breeze (Sanctum)

## 2. Struktur Direktori Kunci
- `app/Http/Controllers/`: Mengelola endpoint web dan API
- `app/Services/`: Lapisan logika bisnis (Domain Services)
- `app/Models/`: Model database dan relasi Eloquent
- `routes/`: Definisi routing `web.php` dan `api.php`
- `database/migrations/`: Skema basis data

## 3. Alur Kerja Utama Aplikasi (Core Workflows)
1. **Autentikasi Pengguna**: Registrasi -> Verifikasi Email -> Login -> Session/Token.
2. **Manajemen Order**: Keranjang -> Checkout -> Midtrans Payment Gateway -> Webhook -> Notifikasi.
3. **Admin Dashboard**: RBAC Role check -> Pelaporan statistik -> Export data.

## 4. Konvensi & Standar Kode yang Digunakan
- Standar formatting: PSR-12 (Laravel Pint)
- Penanganan validasi: Dedicated FormRequest classes
- Format respon API: Laravel JsonResource
```

---

## 4. Checklist Eksekusi Analisis Proyek

- [ ] Memeriksa berkas dependensi (`composer.json`, `package.json`).
- [ ] Memeriksa berkas konfigurasi lingkungan (`.env.example`).
- [ ] Memetakan rute utama (`routes/web.php`, `routes/api.php`).
- [ ] Mengidentifikasi model database dan relasi antar entitas.
- [ ] Mengidentifikasi integrasi API pihak ketiga (payment gateway, SMS, storage).
- [ ] Menyimpulkan arsitektur dan pola desain yang digunakan untuk memandu penulisan kode baru.
