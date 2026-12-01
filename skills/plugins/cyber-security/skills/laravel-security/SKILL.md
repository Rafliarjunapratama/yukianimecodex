---
name: laravel-security
description: >-
  Comprehensive security audit for Laravel applications (Laravel 9, 10, 11+),
  covering Eloquent ORM vulnerabilities, middleware pipelines, policies and gates,
  FormRequest validation, environment hardening, session cookies, and dependency auditing.
---

# Laravel Framework Security Auditor (`laravel-security`)

Skill ini digunakan untuk mengaudit dan memperkuat keamanan aplikasi berbasis **Laravel Framework (versi 9, 10, 11+)**, mencakup analisis konfigurasi lingkungan, arsitektur middleware, model Eloquent, otorisasi Policies/Gates, validasi FormRequest, Blade template engine, dan keamanan dependensi Composer.

---

## 1. Lingkup Audit & Prioritas

- **Prioritas**: `P1 (High)`
- **Target Kerentanan & Area Audit**:
  - Konfigurasi Lingkungan (`.env`): `APP_DEBUG=true` di production, kebocoran `APP_KEY`, database credentials terbuka.
  - Model & Eloquent: Kerentanan Mass Assignment (`$guarded = []`), raw query bypasses (`whereRaw`, `selectRaw`), unescaped subqueries.
  - Route & Middleware Stack: Kekurangan middleware `auth`, `can`, `throttle`, atau manipulasi pipeline middleware.
  - Otorisasi: Auto-discovery policy bypass, hilangnya pemanggilan `$this->authorize()` pada resource controllers.
  - Keamanan Blade: Penggunaan tag mentah `{!! $var !!}` yang memicu XSS.
  - Session & Cookies: Pengaturan flag `SESSION_SECURE_COOKIE`, `SESSION_HTTP_ONLY`, dan enkripsi cookie.
  - File Storage: Paparan symlink `storage:link` ke berkas sensitif internal aplikasi.
  - Deserialisasi Objek & Queues: Rawan eksploitasi jika memproses job serialized yang tidak tepercaya.
  - Dependensi Composer: Paket pihak ketiga yang memiliki kerentanan keamanan publik (CVE).

---

## 2. Indikator Rawan (Red Flags) & Audit Grep Laravel

| Area Audit | Pola Kode Rawan | Risiko Keamanan |
| :--- | :--- | :--- |
| **Config / .env** | `APP_DEBUG=true` pada server publik | Kebocoran stack trace, environment variables, dan database password |
| **Eloquent** | `protected $guarded = [];` | Penyerang dapat mengisi kolom apapun via `$model->create($request->all())` |
| **Raw Queries** | `Model::whereRaw("id = " . $request->id)` | SQL Injection langsung di dalam Eloquent |
| **Blade** | `{!! $comment->body !!}` | Stored XSS jika isi komentar tidak melalui sanitasi |
| **Validation** | Menggunakan `$request->all()` langsung tanpa `$request->validated()` | Data yang tidak tervalidasi diproses oleh logika bisnis |
| **File Storage** | Menyimpan dokumen privat di disk `public` | URL dokumen dapat diakses secara anonim via browser |
| **Queue** | Menggunakan driver `sync` di production untuk task berat | Serangan DoS memblokir worker thread web server |

---

## 3. Langkah-Langkah Prosedur Audit Laravel

### Langkah 1: Audit File Konfigurasi & Environment
1. Buka file `.env` (atau periksa template `.env.example`):
   - Pastikan `APP_DEBUG=false` untuk production.
   - Pastikan `APP_KEY` terisi dengan key base64 yang valid (`php artisan key:generate`).
   - Pastikan `SESSION_SECURE_COOKIE=true` pada environment HTTPS.
   - Periksa `LOG_CHANNEL` (gunakan `daily` atau `stack` yang aman).

### Langkah 2: Audit Model Eloquent & Mass Assignment
1. Telusuri seluruh class model di `app/Models/`:
   - Hindari penggunaan `protected $guarded = [];`.
   - Gunakan pendekatan eksplisit: `protected $fillable = ['field1', 'field2'];`.
   - Pastikan kolom sensitif (`role`, `is_admin`, `balance`, `api_token`) **TIDAK ADA** di dalam `$fillable`.
   - Pastikan kolom rahasia (`password`, `remember_token`, `two_factor_secret`) ada di dalam `protected $hidden`.

### Langkah 3: Audit Controller & FormRequest Validation
1. Pastikan controller menginjeksi FormRequest khusus:
   - Hindari membaca langsung `$request->all()`.
   - Gunakan selalu `$request->validated()` setelah aturan validasi dieksekusi.
2. Periksa method `authorize()` di dalam FormRequest:
   - Jangan biarkan selalu `return true;` jika endpoint memerlukan otorisasi pengguna tertentu.

### Langkah 4: Audit Middleware & Routing
1. Buka file routing (`routes/web.php` dan `routes/api.php`):
   - Pastikan rute internal berada di dalam grup `Route::middleware(['auth'])->group(...)`.
   - Pastikan rute sensitif memiliki pembatasan rate limit (`throttle:60,1`).
2. Periksa middleware global:
   - Pastikan `TrimStrings`, `ConvertEmptyStringsToNull`, `EncryptCookies`, dan `VerifyCsrfToken` aktif.

### Langkah 5: Audit Dependensi Composer
1. Jalankan audit dependensi resmi:
   ```bash
   composer audit
   ```
2. Evaluasi setiap paket yang dilaporkan memiliki vulnerability CVE.

---

## 4. Pola Remediasi & Standar Perbaikan (Before vs After)

### Kasus 1: Perbaikan Mass Assignment & FormRequest

#### ❌ Vulnerable:
```php
// app/Models/Article.php
class Article extends Model {
    protected $guarded = []; // RENTAN!
}

// Controller:
public function store(Request $request) {
    // Input tidak divalidasi dan langsung disimpan
    Article::create($request->all());
    return redirect()->route('articles.index');
}
```

#### ✅ Secure:
```php
// app/Models/Article.php
class Article extends Model {
    protected $fillable = ['title', 'slug', 'content', 'published_at'];
}

// app/Http/Requests/StoreArticleRequest.php
class StoreArticleRequest extends FormRequest {
    public function authorize(): bool {
        return $this->user()->can('create', Article::class);
    }

    public function rules(): array {
        return [
            'title'        => 'required|string|max:200',
            'slug'         => 'required|string|alpha_dash|unique:articles,slug',
            'content'      => 'required|string',
            'published_at' => 'nullable|date',
        ];
    }
}

// Controller:
public function store(StoreArticleRequest $request) {
    // Mengambil HANYA data yang berhasil lolos validasi
    $validated = $request->validated();
    
    // Asosiasikan dengan user yang sedang login
    $request->user()->articles()->create($validated);

    return redirect()->route('articles.index')->with('success', 'Artikel berhasil dibuat.');
}
```

---

### Kasus 2: Mencegah Kebocoran Symlink Storage

Jika aplikasi menyimpan berkas privat (seperti KTP, rekam medis, invoice):

#### ❌ Vulnerable:
Menyimpan berkas sensitif di `storage/app/public` lalu menjalankan `php artisan storage:link`. Berkas dapat diakses publik oleh siapa saja via `https://domain.com/storage/ktp/123.jpg`.

#### ✅ Secure:
1. Simpan di disk lokal privat (`storage/app/private_documents`):
   ```php
   $path = $request->file('ktp')->store('private_documents', 'local');
   ```
2. Sajikan berkas hanya melalui Controller yang memverifikasi Policy:
   ```php
   public function downloadKtp(Document $document)
   {
       $this->authorize('view', $document);

       if (!Storage::disk('local')->exists($document->path)) {
           abort(404);
       }

       return Storage::disk('local')->download($document->path);
   }
   ```

---

## 5. Checklist Verifikasi Laravel Security

- [ ] File `.env` di production memiliki `APP_DEBUG=false` dan `APP_ENV=production`.
- [ ] Kunci enkripsi aplikasi `APP_KEY` terkonfigurasi dengan kuat.
- [ ] Semua model Eloquent menggunakan `$fillable` eksplisit (bebas dari `$guarded = []`).
- [ ] Tidak ada penggunaan raw query unescaped (`whereRaw`, `orderByRaw`, `DB::raw`) dengan variabel input langsung.
- [ ] Semua form mutasi data menggunakan `@csrf` dan FormRequest validation.
- [ ] Rute admin dan API dilindungi oleh middleware otorisasi dan rate limiting.
- [ ] Berkas privat disimpan di luar public web root dan dilindungi Controller Policy.
- [ ] Perintah `composer audit` dijalankan secara berkala di pipeline CI/CD tanpa ada temuan critical/high.
