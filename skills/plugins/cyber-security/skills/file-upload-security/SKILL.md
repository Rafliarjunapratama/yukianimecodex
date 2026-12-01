---
name: file-upload-security
description: >-
  Audit file upload security (CWE-434), extension whitelisting, MIME type inspection,
  polyglot webshell detection, path traversal in filenames, storage isolation outside
  webroot, and DoS prevention in PHP and Laravel applications.
---

# File Upload Security Auditor (`file-upload-security`)

Skill ini digunakan untuk mengaudit, mendeteksi, dan memperkuat fitur **Unggah Berkas (File Upload - CWE-434 / OWASP Top 10 A04:2021)**, mencegah eksekusi webshell berbahaya, bypass ekstensi/MIME, traversal jalur direktori, dan serangan Denial of Service (DoS) melalui berkas berbahaya.

---

## 1. Lingkup Audit & Prioritas

- **Prioritas**: `P1 (High)`
- **Target Kerentanan**:
  - **Unrestricted File Upload / Webshell Execution**: Pengunggahan file executable PHP (`.php`, `.phtml`, `.php5`, `.phar`, `.inc`) ke direktori publik.
  - **Extension Whitelist Bypass**: Trik ekstensi ganda (`shell.php.jpg`), null-byte injection (`shell.php%00.jpg`), atau variasi huruf besar-kecil (`.PhP`).
  - **Client-Supplied MIME Spoofing**: Hanya memvalidasi `$_FILES['file']['type']` atau ekstensi file tanpa memeriksa magic bytes berkas.
  - **Path Traversal Filename**: Nama file mengandung karakter `../../` yang mengizinkan penulisan file menimpa sistem internal.
  - **Image Polyglot Webshell**: File gambar yang valid (JPEG/PNG) yang disisipi kode PHP di dalam metadata EXIF atau payload data gambar.
  - **Decompression Bombs (Zip Bombs) & Pixel Floods**: File berukuran kecil yang membengkak menjadi gigabytes saat diekstrak atau di-decode oleh memory GD/Imagick.

---

## 2. Pola Rawan (Vulnerable Sinks) & Red Flags

| Pola Kode Rawan | Lokasi / Fungsi | Risiko |
| :--- | :--- | :--- |
| `move_uploaded_file($tmp, "uploads/" . $_FILES['file']['name'])` | PHP Native Upload | Path traversal dan penimpaan file langsung via nama asli berkas |
| `in_array($ext, ['jpg', 'png', 'pdf'])` tanpa MIME check | Validasi ekstensi saja | Penyerang mengganti nama `shell.php` menjadi `shell.jpg` jika web server mengeksekusi MIME types tertentu |
| Pengecekan `$_FILES['file']['type']` | PHP Superglobal | Nilai header ini dikirim langsung oleh browser/penyerang, bukan isi file asli |
| Penyimpanan file di direktori publik `public/uploads/` dengan script execution aktif | Konfigurasi Web Server | File `.php` yang diunggah dapat langsung dieksekusi via URL browser |
| Tidak ada batasan ukuran file (`max:2048` atau `upload_max_filesize`) | Controller / php.ini | Serangan DoS kepenuhan disk storage / memory exhaustion |

---

## 3. Langkah-Langkah Prosedur Audit

### Langkah 1: Audit Lokasi Penyimpanan (Storage Isolation)
- **Aturan Emas**: Berkas yang diunggah pengguna **TIDAK BOLEH** disimpan di dalam direktori publik web root dengan hak eksekusi aktif!
- Simpan file di:
  1. Direktori di luar web root (misal: `storage/app/private_uploads`).
  2. Cloud Object Storage terisolasi (Amazon S3, Google Cloud Storage).
  3. Jika terpaksa di dalam public web server, matikan eksekusi script menggunakan konfigurasi web server (.htaccess / Nginx).

### Langkah 2: Audit Validasi Ekstensi & MIME Type
- **Wajib menggunakan Whitelist**: Hanya izinkan ekstensi dan MIME type yang dibutuhkan secara spesifik.
- Periksa bahwa inspeksi MIME type dilakukan dari **konten asli berkas** di server menggunakan ekstensi `fileinfo` (`finfo_file` atau Laravel `file->getMimeType()`), **BUKAN** dari `$_FILES['file']['type']`.

### Langkah 3: Audit Penamaan Berkas (Sanitization & Randomization)
- Jangan pernah menggunakan nama asli file dari pengguna (`$file->getClientOriginalName()`).
- Selalu generate nama acak yang aman menggunakan UUID v4 atau hash acak: `Str::uuid() . '.' . $extension`.

---

## 4. Pola Remediasi & Standar Perbaikan (Before vs After)

### Kasus 1: Validasi File Upload di Laravel (FormRequest)

#### ❌ Vulnerable:
```php
public function upload(Request $request)
{
    // RENTAN: Menyimpan file langsung dengan nama aslinya di public disk
    $file = $request->file('avatar');
    $file->move(public_path('uploads'), $file->getClientOriginalName());
    return back();
}
```

#### ✅ Secure:
```php
public function upload(Request $request)
{
    // AMAN: Validasi ketat ekstensi, MIME type asli, dan batas ukuran
    $validated = $request->validate([
        'avatar' => [
            'required',
            'file',
            'image',                          // Wajib gambar valid
            'mimes:jpeg,png,webp',            // Whitelist ekstensi
            'mimetypes:image/jpeg,image/png,image/webp', // Whitelist MIME type
            'max:2048',                       // Maksimal 2MB
            'dimensions:max_width=4000,max_height=4000', // Cegah pixel flood DoS
        ]
    ]);

    // Simpan dengan nama unik acak ke disk private atau cloud
    $path = $request->file('avatar')->store('avatars', 'private');

    // Catat path di database
    auth()->user()->update(['avatar_path' => $path]);

    return back()->with('success', 'Foto profil berhasil diunggah.');
}
```

---

### Kasus 2: Implementasi PHP Native Upload yang Aman

#### ❌ Vulnerable (PHP Native):
```php
$targetDir = "uploads/";
$targetFile = $targetDir . basename($_FILES["fileToUpload"]["name"]);
move_uploaded_file($_FILES["fileToUpload"]["tmp_name"], $targetFile);
```

#### ✅ Secure (PHP Native):
```php
$allowedTypes = [
    'image/jpeg' => 'jpg',
    'image/png'  => 'png',
    'application/pdf' => 'pdf'
];

$maxFileSize = 2 * 1024 * 1024; // 2MB

$file = $_FILES['document'] ?? null;
if (!$file || $file['error'] !== UPLOAD_ERR_OK) {
    die('Upload error.');
}

if ($file['size'] > $maxFileSize) {
    die('Ukuran file melebihi batas 2MB.');
}

// 1. Cek MIME type asli dari konten file menggunakan finfo
$finfo = new finfo(FILEINFO_MIME_TYPE);
$mimeType = $finfo->file($file['tmp_name']);

if (!array_key_exists($mimeType, $allowedTypes)) {
    die('Tipe file tidak diizinkan.');
}

// 2. Generate nama acak baru dengan ekstensi yang divalidasi dari whitelist
$extension = $allowedTypes[$mimeType];
$randomFileName = bin2hex(random_bytes(16)) . '.' . $extension;

// 3. Simpan di direktori privat di luar web root
$destinationDir = __DIR__ . '/../storage/uploads/';
if (!is_dir($destinationDir)) {
    mkdir($destinationDir, 0750, true);
}

$destinationPath = $destinationDir . $randomFileName;

if (!move_uploaded_file($file['tmp_name'], $destinationPath)) {
    die('Gagal memindahkan file.');
}
```

---

### Kasus 3: Mematikan Eksekusi Script pada Direktori Uploads

Jika berkas terpaksa disimpan di dalam web root, nonaktifkan eksekusi PHP pada web server:

#### Konfigurasi Apache (`.htaccess` di folder `uploads/`):
```apache
# Matikan eksekusi script PHP di direktori ini
<FilesMatch "(?i)\.(php|phtml|php3|php4|php5|phar|inc|cgi|pl|py)$">
    Order Deny,Allow
    Deny from all
</FilesMatch>

# Cegah override konfigurasi
Options -ExecCGI -Indexes
RemoveHandler .php .phtml .php5 .phar
RemoveType .php .phtml .php5 .phar
```

#### Konfigurasi Nginx:
```nginx
location /uploads/ {
    # Jangan teruskan eksekusi ke FastCGI PHP-FPM
    location ~ \.(php|phtml|phar)$ {
        deny all;
    }
}
```

---

## 5. Checklist Verifikasi File Upload

- [ ] Menggunakan whitelist ekstensi yang ketat (bukan blacklist).
- [ ] Memeriksa MIME type asli dari konten berkas menggunakan `fileinfo` (`finfo_file`).
- [ ] Nama berkas di-generate ulang secara acak (`UUID` / `random_bytes`) dan tidak menggunakan nama asli dari klien.
- [ ] Berkas disimpan di luar public web root atau pada isolated cloud storage bucket (S3).
- [ ] Jika disimpan di server web, hak eksekusi script PHP pada direktori upload dinonaktifkan (`.htaccess` / Nginx config).
- [ ] Terdapat batasan ukuran maksimum file (`max:xxxx` KB) untuk mencegah Denial of Service.
- [ ] Gambar yang diunggah di-strip dari metadata EXIF (misal: di-re-encode dengan GD / Imagick) sebelum disimpan.
