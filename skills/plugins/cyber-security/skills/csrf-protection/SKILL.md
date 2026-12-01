---
name: csrf-protection
description: >-
  Audit and enforce Cross-Site Request Forgery (CSRF - CWE-352) protection,
  anti-CSRF tokens, SameSite cookie attributes, state-changing HTTP methods,
  AJAX token headers, and exempted routes in PHP and Laravel applications.
---

# CSRF Protection Auditor (`csrf-protection`)

Skill ini digunakan untuk mengaudit, memverifikasi, dan memperkuat perlindungan terhadap **Cross-Site Request Forgery (CSRF - CWE-352 / OWASP Top 10 A01:2021)** pada seluruh permintaan HTTP yang mengubah status data (*state-changing requests*) seperti `POST`, `PUT`, `PATCH`, dan `DELETE`.

---

## 1. Lingkup Audit & Prioritas

- **Prioritas**: `P0 (Critical)`
- **Target Kerentanan**:
  - Formulir HTML atau permintaan mutasi data tanpa token Anti-CSRF.
  - Aksi perubahan data yang dijalankan melalui metode `GET` (misal: `/user/delete.php?id=10`).
  - Pengecualian rute CSRF yang terlalu longgar di Laravel (`$except` pada `VerifyCsrfToken` middleware).
  - Cookie sesi yang kehilangan atribut `SameSite` (`Lax` atau `Strict`).
  - Endpoint webhook pihak ketiga yang dikecualikan dari CSRF tetapi tidak memvalidasi tanda tangan kriptografi (HMAC).
  - Permintaan AJAX / SPA yang tidak menyertakan header token CSRF (`X-CSRF-TOKEN` / `X-XSRF-TOKEN`).

---

## 2. Pola Rawan (Vulnerable Sinks) & Red Flags

| Pola Kode Rawan | Lokasi / Jenis | Risiko |
| :--- | :--- | :--- |
| `<form action="..." method="POST">` tanpa `@csrf` | Laravel Blade Form | Form gagal verifikasi CSRF atau dieksploitasi jika middleware mati |
| Route::get('/profile/delete', ...)` | Routing State Change | Penyerang dapat memicu aksi via tag `<img src="...">` dari website lain |
| `$except = ['*']` atau `$except = ['api/*', 'admin/*']` | `VerifyCsrfToken.php` | Menonaktifkan proteksi CSRF pada rute internal aplikasi |
| `$_POST` diproses tanpa token check | PHP Native Script | Siapapun dapat membuat website palsu yang mengirim request ke form ini |
| Cookie tanpa `SameSite` | Konfigurasi sesi | Browser mengirim cookie secara otomatis pada cross-site request |

---

## 3. Langkah-Langkah Prosedur Audit

### Langkah 1: Audit Metode HTTP (Safe vs Unsafe Methods)
- **Aturan HTTP (RFC 7231)**: Metode `GET`, `HEAD`, dan `OPTIONS` harus bersifat **Idempotent dan Safe** (TIDAK BOLEH mengubah data, menghapus entri, mentransfer dana, atau mengganti password).
- Periksa seluruh route `Route::get(...)` di Laravel atau handler `if ($_SERVER['REQUEST_METHOD'] === 'GET')` di PHP Native:
  - Pastikan tidak ada operasi `INSERT`, `UPDATE`, atau `DELETE`.

### Langkah 2: Audit Form HTML dan Blade Views
- Buka setiap file tampilan Blade (`.blade.php`) yang memiliki tag `<form method="POST">`.
- Pastikan terdapat direktif `@csrf` di dalam form.
- Jika form menggunakan method `PUT`, `PATCH`, atau `DELETE`, pastikan terdapat `@method('PUT')`.

### Langkah 3: Audit Rute Pengecualian (`VerifyCsrfToken`)
- Buka file middleware CSRF:
  - Laravel 10 kebawah: `app/Http/Middleware/VerifyCsrfToken.php`
  - Laravel 11+: `bootstrap/app.php` (`validateCsrfTokens(except: [...])`)
- Periksa setiap entri dalam daftar pengecualian:
  - *Apakah entri tersebut benar-benar webhook publik (misal: Stripe, Midtrans, GitHub)?*
  - **Kritis**: Jika webhook dikecualikan dari CSRF, pastikan webhook tersebut memverifikasi **Signature HMAC**!

### Langkah 4: Audit Permintaan AJAX / API Frontend
- Pastikan meta tag CSRF tersedia di layout utama: `<meta name="csrf-token" content="{{ csrf_token() }}">`.
- Pastikan HTTP client (Axios, Fetch) dikonfigurasi untuk mengirim header `X-CSRF-TOKEN` atau membaca cookie `XSRF-TOKEN`.

---

## 4. Pola Remediasi & Standar Perbaikan (Before vs After)

### Kasus 1: Perbaikan State-Changing Request (GET ke POST/DELETE)

#### ❌ Vulnerable (Aksi via GET):
```php
// routes/web.php
// RENTAN: Menghapus user menggunakan GET request
Route::get('/users/{user}/delete', [UserController::class, 'destroy']);
```
Penyerang dapat menempatkan `<img src="https://bank.com/users/5/delete">` pada forum atau email phising!

#### ✅ Secure (Menggunakan DELETE dengan CSRF):
```php
// routes/web.php
Route::delete('/users/{user}', [UserController::class, 'destroy'])->middleware(['auth', 'can:delete,user']);
```
Pada Blade View:
```blade
<form action="{{ route('users.destroy', $user) }}" method="POST">
    @csrf
    @method('DELETE')
    <button type="submit" class="btn btn-danger">Hapus Pengguna</button>
</form>
```

---

### Kasus 2: Implementasi CSRF Token di PHP Native

#### ❌ Vulnerable (PHP Native Form):
```php
// process.php
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    // RENTAN: Tidak ada validasi token CSRF
    $email = $_POST['email'];
    update_email($email);
}
```

#### ✅ Secure (Generator & Validator Token Kriptografis):
```php
// session_init.php
session_start();
if (empty($_SESSION['csrf_token'])) {
    $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
}

// form.php
?>
<form action="process.php" method="POST">
    <input type="hidden" name="csrf_token" value="<?= htmlspecialchars($_SESSION['csrf_token'], ENT_QUOTES, 'UTF-8') ?>">
    <input type="email" name="email" required>
    <button type="submit">Simpan</button>
</form>

<?php
// process.php
session_start();
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $submittedToken = $_POST['csrf_token'] ?? '';
    
    // Verifikasi menggunakan hash_equals untuk mencegah timing attack
    if (empty($submittedToken) || !hash_equals($_SESSION['csrf_token'] ?? '', $submittedToken)) {
        http_response_code(403);
        die("Permintaan tidak valid (CSRF token mismatch).");
    }

    // Lanjutkan proses aman...
}
```

---

### Kasus 3: Webhook Exemption dengan Validasi Signature (Laravel)

Jika rute webhook harus dikecualikan dari verifikasi CSRF, amankan dengan verifikasi tanda tangan HMAC:

```php
// app/Http/Controllers/WebhookController.php
public function handleStripe(Request $request)
{
    $signature = $request->header('Stripe-Signature');
    $secret = config('services.stripe.webhook_secret');

    try {
        // Validasi signature payload webhook
        \Stripe\Webhook::constructEvent($request->getContent(), $signature, $secret);
    } catch (\Exception $e) {
        abort(400, 'Invalid Webhook Signature');
    }

    // Proses event webhook yang telah terotentikasi
    return response()->json(['status' => 'success']);
}
```

---

## 5. Checklist Verifikasi CSRF

- [ ] Tidak ada operasi perubahan data (CREATE, UPDATE, DELETE) yang dapat dipicu via metode `GET`.
- [ ] Semua form POST/PUT/DELETE di Blade menyertakan direktif `@csrf`.
- [ ] Cookie sesi dikonfigurasi dengan flag `SameSite=Lax` atau `SameSite=Strict`.
- [ ] Permintaan AJAX / Fetch menyertakan header `X-CSRF-TOKEN` yang valid.
- [ ] Daftar pengecualian CSRF (`$except` / `validateCsrfTokens`) hanya memuat rute webhook eksternal yang terverifikasi.
- [ ] Seluruh endpoint webhook eksternal memverifikasi tanda tangan kriptografis (HMAC / Webhook Secret).
- [ ] Pengujian manual/otomatis memverifikasi bahwa pengiriman form tanpa token CSRF menghasilkan respons `419 Page Expired` atau `403 Forbidden`.
