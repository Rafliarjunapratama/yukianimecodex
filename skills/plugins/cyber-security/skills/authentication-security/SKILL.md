---
name: authentication-security
description: >-
  Audit authentication security (CWE-287 / CWE-384 / CWE-640), password hashing,
  session management, cookie attributes, login brute-force rate limiting,
  password reset token security, and MFA implementation in PHP and Laravel applications.
---

# Authentication Security Auditor (`authentication-security`)

Skill ini digunakan untuk mengaudit dan memperkuat sistem **Autentikasi Pengguna (CWE-287 / OWASP Top 10 A07:2021 - Identification and Authentication Failures)**, manajemen sesi, penyimpanan kata sandi, mekanisme reset password, dan perlindungan terhadap serangan brute-force / credential stuffing.

---

## 1. Lingkup Audit & Prioritas

- **Prioritas**: `P0 (Critical)`
- **Target Kerentanan**:
  - Algoritma hashing kata sandi yang lemah atau tidak aman (MD5, SHA1, plain SHA256 tanpa salt).
  - Session Fixation dan Session Hijacking (tidak melakukan regenerasi session ID saat login).
  - Cookie sesi yang tidak aman (hilangnya flag `HttpOnly`, `Secure`, `SameSite`).
  - Alur Reset Password yang rentan (token mudah ditebak, token tidak expired, tidak single-use, timing attack).
  - Ketiadaan Rate Limiting pada endpoint login, register, 2FA, dan reset password.
  - Enumerasi pengguna (pesan error yang membocorkan apakah username/email terdaftar).
  - Remember-Me Token yang dapat dipalsukan.

---

## 2. Indikator Rawan (Red Flags) & Audit Grep

| Area Audit | Pola Kode Rawan | Risiko |
| :--- | :--- | :--- |
| **Password Hashing** | `md5($password)`, `sha1($password)`, `hash('sha256', $password)` | Rentan terhadap cracking cepat via rainbow table & GPU |
| **Session Fixation** | Login berhasil tanpa `session_regenerate_id(true)` | Penyerang dapat menyuntikkan session ID sebelum korban login |
| **Session Cookies** | `session.cookie_httponly = 0`, `session.cookie_secure = 0` | Cookie sesi dapat dicuri via XSS atau jaringan HTTP biasa |
| **Reset Password** | Token dibuat dengan `rand()`, `mt_rand()`, `time()`, atau `md5(email . time())` | Token dapat ditebak (entropy rendah / pseudo-random lemah) |
| **Verifikasi Token** | `$token === $dbToken` | Rentan terhadap string timing attack |
| **Error Message** | "Email tidak ditemukan" vs "Password salah" | Memungkinkan penyerang melakukan enumerasi akun yang valid |
| **Rate Limiting** | Tidak ada middleware throttling pada route auth | Serangan brute-force / kamus kata sandi |

---

## 3. Standar & Praktik Terbaik

### A. Penyimpanan Kata Sandi (Password Hashing)
- Gunakan fungsi native PHP: `password_hash()` dan `password_verify()`.
- Algoritma standar: `PASSWORD_BCRYPT` (cost minimal 12) atau `PASSWORD_ARGON2ID` (direkomendasikan).
- **Dilarang keras**: Menggunakan MD5, SHA1, atau double-hashing kustom yang tidak standar.

### B. Siklus Hidup Sesi (Session Lifecycle)
- Setiap kali status autentikasi berubah (Login, Logout, Ganti Role):
  - PHP Native: `session_regenerate_id(true)`.
  - Laravel: `$request->session()->regenerate()`.
- Invalidate sesi lama saat logout:
  - `session_unset(); session_destroy();`
  - Laravel: `$request->session()->invalidate(); $request->session()->regenerateToken();`

### C. Alur Reset Password yang Aman
1. Buat token dengan entropy tinggi: `bin2hex(random_bytes(32))`.
2. Simpan token dalam bentuk **hash** di database (misal `hash('sha256', $token)`).
3. Tentukan masa berlaku token yang singkat (15 – 60 menit).
4. Bandingkan token menggunakan `hash_equals()`.
5. Hapus token setelah digunakan sekali (*single-use*).
6. Invalidate semua sesi aktif pengguna setelah password berhasil diubah.

---

## 4. Pola Kode & Remediasi (Before vs After)

### Kasus 1: Password Hashing

#### ❌ Vulnerable (PHP Native):
```php
// RENTAN: Menggunakan MD5 / SHA1
$password = $_POST['password'];
$hashed = md5($password);
$stmt = $pdo->prepare("SELECT * FROM users WHERE email = ? AND password = ?");
$stmt->execute([$_POST['email'], $hashed]);
```

#### ✅ Secure (PHP Native):
```php
// Hashing saat Register:
$password = $_POST['password'];
$hashed = password_hash($password, PASSWORD_ARGON2ID, [
    'memory_cost' => 65536,
    'time_cost'   => 4,
    'threads'     => 1
]); // atau PASSWORD_BCRYPT dengan cost 12

// Verifikasi saat Login:
$stmt = $pdo->prepare("SELECT id, password FROM users WHERE email = ?");
$stmt->execute([$_POST['email']]);
$user = $stmt->fetch();

if ($user && password_verify($_POST['password'], $user['password'])) {
    // Cek apakah hash perlu diperbarui ke standar terbaru
    if (password_needs_rehash($user['password'], PASSWORD_ARGON2ID)) {
        $newHash = password_hash($_POST['password'], PASSWORD_ARGON2ID);
        // update hash di DB...
    }
    session_regenerate_id(true);
    $_SESSION['user_id'] = $user['id'];
} else {
    // Pesan error seragam untuk mencegah enumerasi
    $error = "Email atau password yang Anda masukkan salah.";
}
```

---

### Kasus 2: Konfigurasi Cookie Sesi yang Aman (PHP Native)

#### ❌ Vulnerable:
```php
// Default PHP setting sering kali tidak menyalakan HttpOnly dan Secure
session_start();
```

#### ✅ Secure:
```php
// Set parameter cookie sebelum session_start()
session_set_cookie_params([
    'lifetime' => 0,                      // Session cookie (hilang saat browser ditutup)
    'path'     => '/',
    'domain'   => '',
    'secure'   => true,                   // Hanya dikirim via HTTPS
    'httponly' => true,                   // Mencegah akses via JavaScript (Anti-XSS cookie stealing)
    'samesite' => 'Lax'                   // Melindungi dari CSRF
]);
session_start();
```

Di Laravel, verifikasi file `config/session.php`:
```php
'secure' => env('SESSION_SECURE_COOKIE', true),
'http_only' => true,
'same_site' => 'lax',
```

---

### Kasus 3: Rate Limiting pada Login (Laravel)

#### ❌ Vulnerable:
Route auth tanpa throttling memungkinkan penyerang mencoba ribuan kata sandi per menit.

#### ✅ Secure:
Menggunakan Laravel RateLimiter pada Controller:
```php
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;

public function login(Request $request)
{
    $throttleKey = Str::lower($request->input('email')) . '|' . $request->ip();

    // Batasi maksimal 5 percobaan per menit
    if (RateLimiter::tooManyAttempts($throttleKey, 5)) {
        $seconds = RateLimiter::availableIn($throttleKey);
        return back()->withErrors([
            'email' => "Terlalu banyak percobaan login. Silakan coba lagi dalam $seconds detik."
        ]);
    }

    if (!Auth::attempt($request->only('email', 'password'), $request->boolean('remember'))) {
        RateLimiter::hit($throttleKey, 60); // 60 detik lockout window
        return back()->withErrors([
            'email' => 'Kredensial yang diberikan tidak cocok dengan data kami.'
        ]);
    }

    RateLimiter::clear($throttleKey);
    $request->session()->regenerate();

    return redirect()->intended('/dashboard');
}
```

---

## 5. Checklist Verifikasi Autentikasi

- [ ] Password disimpan menggunakan `password_hash()` dengan algoritma BCRYPT (cost >= 12) atau ARGON2ID.
- [ ] Fungsi `session_regenerate_id(true)` / `$request->session()->regenerate()` dipanggil setelah autentikasi berhasil.
- [ ] Cookie sesi memiliki flag `HttpOnly`, `Secure` (pada lingkungan HTTPS/Production), dan `SameSite` (`Lax` atau `Strict`).
- [ ] Endpoint login, register, dan reset password dilindungi oleh rate limiting / throttling.
- [ ] Token reset password di-generate menggunakan `random_bytes()` dan diverifikasi dengan `hash_equals()`.
- [ ] Token reset password memiliki batas kedaluwarsa (<= 60 menit) dan otomatis hangus setelah digunakan sekali.
- [ ] Pesan kegagalan login bersifat generik ("Email atau password salah") untuk mencegah *user enumeration*.
