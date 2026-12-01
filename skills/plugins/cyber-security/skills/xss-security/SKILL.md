---
name: xss-security
description: >-
  Audit, detect, and remediate Cross-Site Scripting (XSS - CWE-79) vulnerabilities,
  including Reflected, Stored, and DOM-based XSS, Blade template unescaped output,
  context-aware encoding, and Content Security Policy (CSP) in PHP and Laravel applications.
---

# Cross-Site Scripting (XSS) Security Auditor (`xss-security`)

Skill ini digunakan untuk mengaudit, mendeteksi, dan memperbaiki kerentanan **Cross-Site Scripting (XSS - CWE-79 / OWASP Top 10 A03:2021 - Injection)**, mencakup Reflected XSS, Stored XSS, dan DOM-based XSS pada aplikasi PHP Native, framework Laravel (Blade), dan JavaScript frontend.

---

## 1. Lingkup Audit & Prioritas

- **Prioritas**: `P0 (Critical)`
- **Target Kerentanan**:
  - **Reflected XSS**: Input pengguna dari URL query string / POST langsung dicetak ke output HTML tanpa escaping.
  - **Stored XSS**: Data berbahaya tersimpan di database dan dieksekusi saat pengguna lain membuka halaman.
  - **DOM-based XSS**: JavaScript membaca input pengguna (`location.search`, `hash`, dll.) lalu menyisipkannya ke sink DOM yang berbahaya (`innerHTML`, `document.write`).
  - **Blade Unescaped Output**: Penggunaan sintaks raw `{!! $var !!}` di Laravel Blade views.
  - **Context Mismatch**: Escaping untuk HTML Body digunakan di dalam atribut HTML, JavaScript block, atau URL (`href="javascript:..."`).
  - **WYSIWYG / Rich-Text Injection**: Input HTML dari editor (TinyMCE, CKEditor) yang tidak difilter dengan HTMLPurifier.

---

## 2. Pola Rawan (Vulnerable Sinks) & Red Flags

### A. Sink PHP Native
| Pola Kode Rawan | Risiko & Konteks |
| :--- | :--- |
| `echo $_GET['search'];` | Reflected XSS langsung di HTML body |
| `print $user_input;` | Output langsung tanpa escaping |
| `htmlspecialchars($var)` tanpa flag | Default sebelum PHP 5.4 tidak meng-escape single quotes (`'`) |
| `<a href="<?= $user_url ?>">` | Penyerang dapat menyuntikkan `javascript:alert(1)` |
| `<input value="<?= $val ?>">` | Attribut breakout jika `$val` mengandung tanda kutip |

### B. Sink Laravel Blade
| Pola Kode Rawan | Risiko |
| :--- | :--- |
| `{!! $userInput !!}` | Raw output bypasses Blade auto-escaping (`htmlspecialchars`) |
| `{!! strip_tags($input) !!}` | `strip_tags` tidak aman terhadap atribut berbahaya seperti `<img src=x onerror=alert(1)>` |
| `<script>let data = {!! $data !!};</script>` | XSS dalam tag script |

### C. Sink DOM JavaScript
| Pola Sink Rawan | Alternatif Aman |
| :--- | :--- |
| `element.innerHTML = userInput;` | `element.textContent = userInput;` |
| `document.write(userInput);` | `document.createElement(...)` + DOM methods |
| `element.outerHTML = userInput;` | Hindari manipulasi raw HTML |
| `eval(userInput);` / `setTimeout(str)` | Jangan mengeksekusi string sebagai kode |

---

## 3. Aturan Context-Aware Output Encoding

Escaping harus disesuaikan dengan **konteks** tempat data akan ditampilkan:

### 1. Konteks HTML Body (Di antara tag `<div>...</div>` atau `<p>...</p>`)
- **PHP Native**:
  ```php
  echo htmlspecialchars($data, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
  ```
- **Laravel Blade**:
  ```blade
  {{ $data }}  {{-- Blade otomatis menggunakan htmlspecialchars --}}
  ```

### 2. Konteks Atribut HTML (`<input value="...">` atau `<div title="...">`)
- Nilai atribut **wajib dibungkus dengan tanda kutip ganda** (`"`).
- Karakter `"` harus di-escape menjadi `&quot;`.
- Gunakan `htmlspecialchars($data, ENT_QUOTES, 'UTF-8')`.

### 3. Konteks URL / Tautan (`<a href="...">`)
- **Peringatan**: `htmlspecialchars` **TIDAK MENCEGAH** XSS jika URL berawalan protokol `javascript:` atau `data:`.
- **Validasi Protokol**:
  ```php
  function safeUrl(string $url): string {
      $parsed = parse_url($url);
      $scheme = strtolower($parsed['scheme'] ?? '');
      if (!in_array($scheme, ['http', 'https', 'mailto'], true)) {
          return '#'; // Tolak skema berbahaya
      }
      return htmlspecialchars($url, ENT_QUOTES, 'UTF-8');
  }
  ```

### 4. Konteks JavaScript Block (`<script>var data = ...;</script>`)
- **Dilarang**: Menyisipkan string langsung ke blok JavaScript.
- Gunakan `json_encode()` dengan flag proteksi:
  ```php
  // PHP Native:
  echo json_encode($data, JSON_HEX_TAG | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_HEX_AMP);
  
  // Laravel Blade:
  @json($data)
  ```

---

## 4. Pola Remediasi & Standar Perbaikan (Before vs After)

### Kasus 1: Perbaikan Blade Raw Output (`{!! ... !!}`)

#### ❌ Vulnerable:
```blade
<div class="user-bio">
    {!! $user->bio !!}
</div>
```

#### ✅ Secure (Jika teks biasa):
```blade
<div class="user-bio">
    {{ $user->bio }}
</div>
```

#### ✅ Secure (Jika teks berupa HTML kaya/WYSIWYG, wajib sanitasi server-side):
Gunakan library seperti `mews/purifier` (HTMLPurifier wrapper untuk Laravel):
```blade
<div class="user-bio">
    {!! clean($user->bio) !!}
</div>
```

---

### Kasus 2: DOM-based XSS pada JavaScript Frontend

#### ❌ Vulnerable:
```javascript
// Mengambil parameter query dan langsung memasukkan ke innerHTML
const params = new URLSearchParams(window.location.search);
const username = params.get('name');
document.getElementById('greeting').innerHTML = "Halo, " + username;
```

#### ✅ Secure:
```javascript
// Gunakan textContent untuk mencegah parsing HTML
const params = new URLSearchParams(window.location.search);
const username = params.get('name');
document.getElementById('greeting').textContent = "Halo, " + (username || 'Pengunjung');
```

---

### Kasus 3: Implementasi Content Security Policy (CSP)

Tambahkan header CSP pada respons HTTP melalui middleware untuk memitigasi dampak jika terjadi kebocoran XSS:

```php
// app/Http/Middleware/SecurityHeaders.php
public function handle(Request $request, Closure $next)
{
    $response = $next($request);

    $csp = "default-src 'self'; " .
           "script-src 'self' 'nonce-" . app('csp-nonce') . "'; " .
           "style-src 'self' 'unsafe-inline'; " .
           "img-src 'self' data: https:; " .
           "object-src 'none'; " .
           "base-uri 'self';";

    $response->headers->set('Content-Security-Policy', $csp);
    $response->headers->set('X-Content-Type-Options', 'nosniff');
    $response->headers->set('X-XSS-Protection', '1; mode=block');

    return $response;
}
```

---

## 5. Checklist Verifikasi XSS

- [ ] Seluruh variabel dinamis pada file Blade dieksekusi menggunakan `{{ $var }}` (bukan `{!! $var !!}`).
- [ ] Penggunaan `{!! ... !!}` hanya diizinkan untuk HTML yang telah dibersihkan oleh HTMLPurifier / DOMPurify.
- [ ] Semua output dinamis di PHP Native di-escape menggunakan `htmlspecialchars($var, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8')`.
- [ ] Tautan URL (`href` / `src`) memvalidasi skema protokol (`http://` atau `https://`) untuk mencegah `javascript:`.
- [ ] Variabel yang dikirim ke script JavaScript di-encode menggunakan `@json($var)` atau `json_encode(..., JSON_HEX_TAG)`.
- [ ] Frontend JavaScript tidak menggunakan sink rawan seperti `innerHTML`, `outerHTML`, atau `eval` dengan input pengguna.
- [ ] Header keamanan `Content-Security-Policy` dan `X-Content-Type-Options: nosniff` diaktifkan.
