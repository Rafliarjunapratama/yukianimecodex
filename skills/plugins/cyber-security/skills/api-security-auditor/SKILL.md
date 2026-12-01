---
name: api-security-auditor
description: >-
  Audit REST API security against the OWASP API Security Top 10, check JWT token
  validation, endpoint authorization (BOLA/BFLA), rate limiting, excessive data exposure,
  mass assignment, and CORS misconfigurations.
---

# API Security Auditor (`api-security-auditor`)

Skill ini digunakan untuk mengaudit dan memperkuat keamanan antarmuka pemrograman aplikasi (**REST APIs**) dengan mengacu pada standar **OWASP API Security Top 10 (2023)**, mencakup validasi token JWT/Bearer, BOLA, BFLA, rate limiting, pembatasan data berlebih (*excessive data exposure*), dan konfigurasi CORS.

---

## 1. Lingkup Audit & Prioritas

- **Prioritas**: `P1 (High)`
- **Klasifikasi Ancaman (OWASP API Top 10:2023)**:
  - **API1:2023 Broken Object Level Authorization (BOLA)**: Akses tidak sah ke objek lain melalui manipulasi ID pada URI endpoint API.
  - **API2:2023 Broken Authentication**: Token JWT tanpa verifikasi signature, algoritma lemah (`none` atau rawan confusion), tidak ada masa berlaku (`exp`), secret key entropy rendah.
  - **API3:2023 Broken Object Property Level Authorization (BOPLA)**:
    - *Excessive Data Exposure*: Mengembalikan seluruh kolom model (password hash, secret key, internal status).
    - *Mass Assignment*: Klien dapat memanipulasi field terlarang melalui payload JSON.
  - **API4:2023 Unrestricted Resource Consumption**: Ketiadaan rate limiting/throttling, unbounded pagination (`limit=1000000`), payload request tanpa batas ukuran.
  - **API5:2023 Broken Function Level Authorization (BFLA)**: Endpoint administratif (`/api/v1/admin/users`) dapat dipanggil oleh token pengguna biasa.
  - **API8:2023 Security Misconfiguration & CORS**: Pengaturan `Access-Control-Allow-Origin: *` yang digabung dengan `Access-Control-Allow-Credentials: true`.

---

## 2. Pola Rawan (Vulnerable Patterns) & Red Flags

| Area Audit | Pola Kode Rawan | Risiko |
| :--- | :--- | :--- |
| **API Response** | `return response()->json($user);` | Mengembalikan hash password, remember_token, two_factor_secret ke JSON |
| **JWT Verification** | Mengabaikan pengecekan algoritma atau membiarkan algoritma `none` | Pemalsuan token tanpa secret key |
| **BOLA** | `GET /api/documents/{id}` tanpa cek pemilik dokumen | Token pengguna A dapat mengunduh dokumen pengguna B |
| **BFLA** | `Route::prefix('api/admin')->group(...)` tanpa middleware role | Pengguna biasa dengan token API valid dapat mengakses fungsi admin |
| **Rate Limiting** | Rute API publik (login, OTP, search) tanpa middleware `throttle` | Brute force, scraping, atau serangan denial of service |
| **CORS** | Header `Access-Control-Allow-Origin: *` pada endpoint sensitif | Kebocoran data lintas domain |

---

## 3. Langkah-Langkah Prosedur Audit

### Langkah 1: Audit Token & Autentikasi (JWT / Sanctum / Passport)
1. Periksa bagaimana token diverifikasi:
   - Apakah signature diverifikasi pada setiap request?
   - Apakah algoritma dipatok secara eksplisit (misal: `RS256` atau `HS256`) untuk mencegah *Algorithm Confusion Attack*?
   - Apakah token memiliki klaim masa kedaluwarsa (`exp`) yang wajar (15-60 menit untuk access token)?
   - Apakah secret key JWT disimpan di environment variable (`.env`) dan memiliki panjang minimal 256-bit acak?

### Langkah 2: Audit Otorisasi Endpoint (BOLA & BFLA)
1. Periksa setiap rute yang menerima parameter ID (`/api/v1/{resource}/{id}`):
   - Pastikan ada verifikasi kepemilikan (`$request->user()->can('view', $resource)`).
2. Periksa rute dengan hak akses khusus (Admin, Supervisor):
   - Pastikan dilindungi middleware spesifik (contoh: `middleware(['auth:sanctum', 'ability:admin'])`).

### Langkah 3: Audit Respon JSON & Data Exposure
1. Cari penggunaan langsung `return response()->json($model)`.
2. Pastikan aplikasi menggunakan **API Resource Transformers** (seperti Laravel API Resources) atau DTO untuk memfilter field yang dikirim ke pengguna.
3. Pastikan kolom sensitif (`password`, `remember_token`, `pin`, `stripe_id`) didefinisikan dalam `$hidden` pada Model atau dikecualikan dalam Transformer.

### Langkah 4: Audit Rate Limiting & Resource Bounds
1. Periksa file konfigurasi rate limiting (`RouteServiceProvider.php` atau `routes/api.php`):
   - Standar: `throttle:api` (misal 60 request per menit).
   - Endpoint login/auth: maksimal 5 percobaan per menit.
2. Batasi nilai parameter pagination (misal `per_page` maksimal 100 item).

---

## 4. Pola Remediasi & Standar Perbaikan (Before vs After)

### Kasus 1: Mitigasi Excessive Data Exposure (Laravel API Resources)

#### ❌ Vulnerable (Direct Model Serialization):
```php
public function show($id)
{
    $user = User::findOrFail($id);
    // RENTAN: Menampilkan seluruh field database termasuk password hash dan token
    return response()->json($user);
}
```

#### ✅ Secure (Explicit API Resource):
```php
// app/Http/Resources/UserResource.php
class UserResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        // AMAN: Hanya expose field publik yang diperlukan
        return [
            'id'         => $this->id,
            'name'       => $this->name,
            'email'      => $this->email,
            'created_at' => $this->created_at->toISOString(),
        ];
    }
}

// Controller:
public function show(Request $request, User $user)
{
    $this->authorize('view', $user);
    return new UserResource($user);
}
```

---

### Kasus 2: Mitigasi BOLA / BFLA pada Route API

#### ❌ Vulnerable:
```php
// routes/api.php
Route::middleware('auth:sanctum')->group(function () {
    Route::get('/orders/{id}', [OrderApiController::class, 'show']);
    Route::delete('/admin/users/{id}', [AdminApiController::class, 'deleteUser']);
});
```

#### ✅ Secure:
```php
// routes/api.php
Route::middleware('auth:sanctum')->group(function () {
    // 1. Scoped route model binding & policy untuk mencegah BOLA
    Route::get('/orders/{order}', [OrderApiController::class, 'show'])
        ->can('view', 'order');

    // 2. Middleware peran khusus untuk mencegah BFLA
    Route::prefix('admin')->middleware('role:admin')->group(function () {
        Route::delete('/users/{user}', [AdminApiController::class, 'deleteUser'])
            ->can('delete', 'user');
    });
});
```

---

### Kasus 3: Konfigurasi Rate Limiting Ketat (Laravel)

```php
// app/Providers/RouteServiceProvider.php (atau bootstrap/app.php di Laravel 11)
RateLimiter::for('api', function (Request $request) {
    return Limit::perMinute(60)->by($request->user()?->id ?: $request->ip());
});

RateLimiter::for('auth-endpoints', function (Request $request) {
    return Limit::perMinute(5)->by($request->ip())->response(function () {
        return response()->json([
            'error' => 'Too Many Requests',
            'message' => 'Terlalu banyak permintaan. Silakan tunggu 1 menit.'
        ], 429);
    });
});
```

---

## 5. Checklist Verifikasi API Security

- [ ] Seluruh endpoint private dilindungi autentikasi token (`Bearer token`, `Sanctum`, atau `JWT`).
- [ ] Token JWT memvalidasi signature, masa berlaku (`exp`), dan menggunakan algoritma kriptografi yang kuat (`RS256` / `HS256`).
- [ ] Tidak ada endpoint `/api/{resource}/{id}` yang mengizinkan pembacaan atau mutasi data tanpa verifikasi kepemilikan (BOLA protection).
- [ ] Endpoint administratif dilindungi otorisasi peran server-side (BFLA protection).
- [ ] Seluruh respons API diformat menggunakan Resource Transformer untuk mencegah kebocoran data sensitif.
- [ ] Rate limiting / Throttling diaktifkan pada semua rute API, khususnya rute autentikasi dan pencarian.
- [ ] Konfigurasi CORS hanya mengizinkan origin whitelist tepercaya (tidak menggunakan wildcard `*` dengan credentials).
- [ ] Input payload JSON divalidasi secara ketat terhadap schema (FormRequest / Validator).
