---
name: sql-injection-auditor
description: >-
  Audit source code for SQL Injection (CWE-89) vulnerabilities, raw SQL queries,
  dynamic query building, unescaped string interpolation, and ensure proper use of
  PDO prepared statements and ORM parameterization in PHP and Laravel applications.
---

# SQL Injection Auditor (`sql-injection-auditor`)

Skill ini digunakan untuk mengaudit, mendeteksi, dan memperbaiki kerentanan **SQL Injection (SQLi) - CWE-89 / OWASP Top 10 A03:2021 (Injection)** pada aplikasi PHP Native, PDO, MySQLi, dan framework Laravel (Eloquent / Query Builder).

---

## 1. Lingkup Audit & Prioritas

- **Prioritas**: `P0 (Critical)`
- **Target Kerentanan**:
  - Classic In-Band SQLi (UNION-based, Error-based)
  - Blind SQLi (Boolean-based, Time-based)
  - Second-Order SQLi (data dari database disisipkan ke query kedua tanpa sanitasi)
  - Raw Query Injection pada ORM/Query Builder (`DB::raw`, `whereRaw`, `havingRaw`, `orderByRaw`)
  - Dynamic Table / Column Name Injection (bagian query yang tidak bisa di-parameterize)

---

## 2. Pola Rawan (Vulnerable Sinks) & Regex Deteksi

### A. PHP Native & PDO

| Fungsi / Sink Rawan | Deskripsi Risiko | Pola Pencarian (Regex/Grep) |
| :--- | :--- | :--- |
| `mysqli_query($conn, "...$var...")` | Interpolasi variabel langsung ke query MySQLi | `mysqli_query\s*\([^,]+,\s*["'].*\$` |
| `$pdo->query("...$var...")` | PDO query langsung tanpa prepared statement | `->query\s*\(\s*["'].*\$` |
| `$pdo->exec("...$var...")` | PDO exec dengan konkatenasi string | `->exec\s*\(\s*["'].*\$` |
| `mysql_query(...)` | Fungsi ekstensi PHP legacy (sangat berbahaya) | `\bmysql_query\b` |
| Konkatenasi query | Penggabungan string titik (`.`) untuk query | `SELECT.*FROM.*WHERE.*\.\s*\$` |

### B. Laravel Eloquent & Query Builder

| Method Rawan | Deskripsi Risiko | Pola Pencarian |
| :--- | :--- | :--- |
| `DB::raw("...$var...")` | Raw expression tanpa binding parameter | `DB::raw\s*\([^)]*\$` |
| `whereRaw("...$var...")` | Raw WHERE clause dengan variabel langsung | `->whereRaw\s*\(\s*["'].*\$` |
| `havingRaw(...)` / `selectRaw(...)` | Raw HAVING / SELECT clause rentan | `->(havingRaw\|selectRaw)\s*\(\s*["'].*\$` |
| `orderByRaw("...$var...")` | Mengizinkan manipulasi urutan sorting dan blind SQLi | `->orderByRaw\s*\([^)]*\$` |
| Dynamic `orderBy($col, $dir)` | Kolom atau arah sorting dari input user tanpa whitelist | `->orderBy\s*\(\s*\$request->` |

---

## 3. Langkah-Langkah Prosedur Audit

### Langkah 1: Pemindaian Sink (Source-to-Sink Tracing)
1. Cari semua pemanggilan query database:
   - PHP Native: `query(`, `exec(`, `mysqli_query(`, `mysqli_real_query(`.
   - Laravel: `DB::select(`, `DB::statement(`, `whereRaw(`, `havingRaw(`, `orderByRaw(`, `selectRaw(`.
2. Identifikasi sumber input pengguna (Source):
   - `$_GET`, `$_POST`, `$_REQUEST`, `$_COOKIE`, `$_SERVER['HTTP_*']`
   - Laravel: `$request->input()`, `$request->get()`, `$request->{key}`, `$request->route('{key}')`
3. Telusuri apakah nilai dari Source masuk ke Sink tanpa *Parameterized Prepared Statement*.

### Langkah 2: Audit Dynamic Clauses (Identifiers & Keywords)
Prepared statements hanya berlaku untuk **nilai data (literals)**, bukan untuk:
- Nama tabel (`FROM $table`)
- Nama kolom (`SELECT $col`, `ORDER BY $col`)
- Arah urutan (`ASC` / `DESC`)

**Verifikasi**: Jika input user menentukan kolom/tabel/urutan, harus menggunakan **Whitelist Validation** yang ketat!

---

## 4. Pola Remediasi & Standar Perbaikan (Before vs After)

### Kasus 1: PHP Native / PDO (Prepared Statements)

#### ❌ Vulnerable (Raw Interpolation):
```php
// RENTAN: Input user langsung digabungkan ke query
$id = $_GET['id'];
$stmt = $pdo->query("SELECT * FROM users WHERE id = " . $id);
$user = $stmt->fetch();
```

#### ✅ Secure (PDO Parameterized Query):
```php
// AMAN: Menggunakan Prepared Statement dengan placeholder (?) atau named (:id)
$id = $_GET['id'];
$stmt = $pdo->prepare("SELECT * FROM users WHERE id = :id");
$stmt->execute(['id' => $id]);
$user = $stmt->fetch(PDO::FETCH_ASSOC);
```

---

### Kasus 2: Laravel Eloquent / Query Builder (`whereRaw`)

#### ❌ Vulnerable (Direct Interpolation):
```php
// RENTAN: Menggunakan string interpolation di whereRaw
$status = $request->input('status');
$users = User::whereRaw("status = '$status'")->get();
```

#### ✅ Secure (Query Builder Binding):
```php
// AMAN Cara 1: Menggunakan parameter binding pada whereRaw
$users = User::whereRaw("status = ?", [$request->input('status')])->get();

// AMAN Cara 2: Gunakan fluent query builder bawaan (Direkomendasikan)
$users = User::where('status', $request->input('status'))->get();
```

---

### Kasus 3: Dynamic Order By / Column Whitelisting

#### ❌ Vulnerable:
```php
// RENTAN: Kolom order by langsung dari request pengguna
$column = $request->query('sort_by');
$direction = $request->query('dir', 'asc');
$products = DB::table('products')->orderByRaw("$column $direction")->get();
```

#### ✅ Secure (Strict Whitelist Validation):
```php
// AMAN: Validasi ketat terhadap daftar kolom yang diizinkan
$allowedSortColumns = ['name', 'price', 'created_at', 'stock'];
$allowedDirections = ['asc', 'desc'];

$column = in_array($request->query('sort_by'), $allowedSortColumns, true)
    ? $request->query('sort_by')
    : 'created_at';

$direction = in_array(strtolower($request->query('dir')), $allowedDirections, true)
    ? strtolower($request->query('dir'))
    : 'asc';

$products = DB::table('products')->orderBy($column, $direction)->get();
```

---

### Kasus 4: Dynamic `WHERE IN (...)` Clauses

#### ❌ Vulnerable:
```php
// RENTAN: Implode array user input langsung ke query string
$ids = implode(',', $_POST['ids']); // ids = [1, 2, "3) OR (1=1"]
$pdo->query("SELECT * FROM products WHERE id IN ($ids)");
```

#### ✅ Secure:
```php
// AMAN: Buat placeholder dinamis sejumlah elemen array
$ids = (array) ($_POST['ids'] ?? []);
if (empty($ids)) {
    return [];
}

// Laravel Eloquent:
$products = Product::whereIn('id', $ids)->get();

// PDO Native:
$placeholders = implode(',', array_fill(0, count($ids), '?'));
$stmt = $pdo->prepare("SELECT * FROM products WHERE id IN ($placeholders)");
$stmt->execute(array_values($ids));
$products = $stmt->fetchAll(PDO::FETCH_ASSOC);
```

---

## 5. Checklist Verifikasi Keamanan SQL

- [ ] Tidak ada interpolasi string (`"$var"`) atau penggabungan (`. $var`) di dalam string query SQL.
- [ ] Semua query interaktif menggunakan `PDO::prepare()` atau Eloquent standard methods.
- [ ] Atribut PDO Error Mode diatur ke Exception: `$pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION)`.
- [ ] Atribut PDO Emulated Prepares dimatikan jika database driver mendukung real prepared statements: `$pdo->setAttribute(PDO::ATTR_EMULATE_PREPARES, false)`.
- [ ] Tidak ada metode `DB::raw()`, `whereRaw()`, atau `orderByRaw()` yang menerima parameter mentah dari `$request` tanpa array binding `[?]`.
- [ ] Pengurutan dinamis (`ORDER BY`) dan pemilihan kolom dinamis diverifikasi menggunakan Whitelist `in_array(..., true)`.
- [ ] Tidak ada database error message / stack trace yang dibocorkan ke client saat query gagal (gunakan generic error + internal logging).
