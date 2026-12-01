---
name: php-security
description: >-
  Audit native PHP security, PDO database connections, session management,
  File Inclusion (LFI/RFI - CWE-98), Command Injection (CWE-78), Insecure Deserialization
  (CWE-502), type juggling, and php.ini hardening.
---

# PHP Native Security Auditor (`php-security`)

Skill ini digunakan untuk mengaudit dan memperkuat aplikasi **PHP Native (Procedural & Object-Oriented)**, koneksi basis data PDO/MySQLi, manajemen sesi murni, pencegahan File Inclusion (LFI/RFI), Command Injection / RCE, Insecure Deserialization, PHP Type Juggling, dan pengerasan konfigurasi `php.ini`.

---

## 1. Lingkup Audit & Prioritas

- **Prioritas**: `P1 (High)`
- **Target Kerentanan**:
  - **Local / Remote File Inclusion (LFI / RFI - CWE-98)**: Penggunaan fungsi `include`, `require`, `include_once`, `require_once` dengan variabel masukan pengguna.
  - **Command Injection / Remote Code Execution (RCE - CWE-78 / CWE-94)**: Penggunaan fungsi eksekusi sistem seperti `system()`, `exec()`, `shell_exec()`, `passthru()`, `popen()`, `proc_open()`, atau backtick operator (`` ` ``).
  - **Insecure Deserialization (CWE-502)**: Penggunaan `unserialize()` pada data masukan pengguna atau cookie tanpa `allowed_classes => false`.
  - **PHP Type Juggling**: Perbandingan longgar (`==`) pada hash kata sandi, token verifikasi, atau session checks.
  - **Direct Superglobal Access**: Penggunaan langsung `$_GET`, `$_POST`, `$_REQUEST`, `$_SERVER['PHP_SELF']` tanpa sanitasi atau validasi tipe data.
  - **php.ini Misconfiguration**: `display_errors = On` di production, `allow_url_fopen = On`, `allow_url_include = On`, `expose_php = On`.

---

## 2. Pola Rawan (Vulnerable Sinks) & Red Flags

| Fungsi Sink Rawan | Jenis Kerentanan | Pola Pencarian (Regex) |
| :--- | :--- | :--- |
| `include($_GET['page'])` | Local File Inclusion (LFI) / RFI | `(include\|require)(_once)?\s*\([^)]*\$` |
| `system($cmd)` / `exec($cmd)` | OS Command Injection | `\b(system\|exec\|passthru\|shell_exec\|popen\|proc_open)\s*\(` |
| `` `$userInput` `` | Backtick Execution (RCE) | `` `[^`]*\$[^`]*` `` |
| `eval($code)` | Arbitrary Code Execution | `\beval\s*\(` |
| `unserialize($data)` | Object Injection / Gadget Chain | `\bunserialize\s*\([^)]*\$` |
| `preg_replace('/.../e', ...)` | Deprecated Eval Regex Flag | `preg_replace\s*\(\s*['"][^'"]*\/e` |
| `hash == "0e..."` | Type Juggling Bypass | `==\s*['"]0e` |

---

## 3. Langkah-Langkah Prosedur Audit

### Langkah 1: Audit File Inclusion (LFI / RFI)
1. Cari semua pemanggilan `include`, `require`, `include_once`, `require_once`.
2. Pastikan argumen path **tidak** menerima variabel dari `$_GET`, `$_POST`, atau input luar.
3. Jika path harus dinamis, pastikan menggunakan **Strict Whitelist** atau mapping asosiatif:
   ```php
   $allowedPages = [
       'home'    => __DIR__ . '/pages/home.php',
       'about'   => __DIR__ . '/pages/about.php',
       'contact' => __DIR__ . '/pages/contact.php'
   ];
   $page = $_GET['page'] ?? 'home';
   if (!array_key_exists($page, $allowedPages)) {
       http_response_code(404);
       die('Halaman tidak ditemukan');
   }
   require_once $allowedPages[$page];
   ```

### Langkah 2: Audit Command Injection & System Execution
1. Cari seluruh pemanggilan fungsi eksekusi shell (`exec`, `shell_exec`, `system`, `passthru`).
2. Hindari menjalankan perintah OS secara dinamis jika memungkinkan (gunakan fungsi native PHP atau library resmi).
3. Jika mutlak harus memanggil perintah shell:
   - Gunakan `escapeshellarg()` untuk setiap parameter individual.
   - Gunakan `escapeshellcmd()` untuk sanitasi perintah.

### Langkah 3: Audit Deserialisasi Objek
1. Cari setiap pemanggilan `unserialize()`.
2. Ganti dengan `json_encode()` dan `json_decode()` untuk serialisasi data.
3. Jika harus menggunakan `unserialize()`, matikan instansiasi class:
   ```php
   $data = unserialize($payload, ['allowed_classes' => false]);
   ```

### Langkah 4: Audit Perbandingan Tipe Data (Strict Comparison)
1. Hindari operator perbandingan longgar `==` dan `!=` saat memeriksa kredensial, token, atau role.
2. Selalu gunakan operator identik `===` dan `!==`.
3. Untuk perbandingan string rahasia/token, gunakan `hash_equals()` untuk mencegah timing attacks.

---

## 4. Pola Remediasi & Standar Perbaikan (Before vs After)

### Kasus 1: Perbaikan LFI / Path Traversal

#### ❌ Vulnerable:
```php
// RENTAN: Penyerang bisa mengirim ?page=../../../../etc/passwd atau path shell
$page = $_GET['page'];
include($page . ".php");
```

#### ✅ Secure (Whitelist Dictionary Mapping):
```php
$pageKey = $_GET['page'] ?? 'dashboard';

// Hanya izinkan key yang terdaftar dalam whitelist
$routes = [
    'dashboard' => __DIR__ . '/views/dashboard.php',
    'profile'   => __DIR__ . '/views/profile.php',
    'settings'  => __DIR__ . '/views/settings.php',
];

if (!isset($routes[$pageKey])) {
    http_response_code(404);
    include __DIR__ . '/views/404.php';
    exit;
}

// Sertakan file yang aman dan terisolasi
include $routes[$pageKey];
```

---

### Kasus 2: Perbaikan Command Injection

#### ❌ Vulnerable:
```php
// RENTAN: Penyerang menyisipkan "; rm -rf /" atau "&& cat /etc/passwd"
$ip = $_POST['ip'];
$output = shell_exec("ping -c 4 " . $ip);
echo "<pre>$output</pre>";
```

#### ✅ Secure:
```php
$ip = $_POST['ip'] ?? '';

// 1. Validasi format IP secara ketat menggunakan filter native PHP
if (!filter_var($ip, FILTER_VALIDATE_IP)) {
    http_response_code(400);
    die('Format IP Address tidak valid.');
}

// 2. Gunakan escapeshellarg untuk keamanan berlapis
$safeIp = escapeshellarg($ip);
$output = shell_exec("ping -c 4 " . $safeIp);

echo "<pre>" . htmlspecialchars($output, ENT_QUOTES, 'UTF-8') . "</pre>";
```

---

### Kasus 3: Hardening Konfigurasi `php.ini`

Terapkan pengaturan berikut pada environment production (`php.ini`):

```ini
; Sembunyikan error dari layar pengguna (catat di file log)
display_errors = Off
display_startup_errors = Off
log_errors = On
error_log = /var/log/php/error.log

; Matikan eksekusi URL jarak jauh pada file inclusion
allow_url_fopen = Off
allow_url_include = Off

; Sembunyikan informasi versi PHP dari header HTTP
expose_php = Off

; Batasi akses filesystem ke direktori proyek saja
open_basedir = /var/www/html/:/tmp/

; Nonaktifkan fungsi-fungsi shell berbahaya yang tidak digunakan
disable_functions = exec,passthru,shell_exec,system,proc_open,popen,curl_multi_exec,parse_ini_file,show_source

; Batasi durasi dan memori eksekusi untuk mencegah DoS
max_execution_time = 30
memory_limit = 128M
post_max_size = 10M
upload_max_filesize = 5M
```

---

## 5. Checklist Verifikasi PHP Native Security

- [ ] Tidak ada masukan pengguna yang diteruskan ke fungsi `include`, `require`, atau `eval`.
- [ ] Fungsi eksekusi shell (`exec`, `system`, dll.) dihindari atau dilindungi dengan validasi filter dan `escapeshellarg()`.
- [ ] Penggunaan `unserialize()` digantikan dengan format data JSON aman (`json_decode`).
- [ ] Seluruh perbandingan token, password hash, dan status sesi menggunakan `===` atau `hash_equals()`.
- [ ] Koneksi PDO menggunakan mode prepared statements non-emulated: `PDO::ATTR_EMULATE_PREPARES => false`.
- [ ] Pengaturan `php.ini` di production mengunci `display_errors = Off`, `allow_url_include = Off`, dan mendefinisikan `disable_functions`.
- [ ] Cookie sesi dikonfigurasi secara aman sebelum `session_start()` (`httponly`, `secure`, `samesite`).
