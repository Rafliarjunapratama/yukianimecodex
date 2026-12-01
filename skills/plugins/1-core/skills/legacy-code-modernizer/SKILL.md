---
name: legacy-code-modernizer
description: >-
  Modernize legacy codebases (PHP 5.x/7.x to PHP 8.x+, procedural spaghetti to
  modern OOP/Laravel, deprecated functions, type safety upgrades) safely and incrementally.
---

# Legacy Code Modernizer (`legacy-code-modernizer`)

Skill ini digunakan untuk merestrukturisasi, memperbarui, dan memodernisasi basis kode lama (**Legacy Codebases**) yang belum terstruktur (seperti PHP 5.x/7.x prosedural spaghetti) menuju standar modern **PHP 8.x+**, framework berbasis MVC (seperti Laravel), serta menghilangkan fungsi-fungsi yang telah usang (*deprecated*).

---

## 1. Strategi Modernisasi Tanpa Henti (Zero-Downtime Migration)

Gunakan pola **Strangler Fig Pattern**:
1. Jangan langsung menulis ulang (*rewrite*) seluruh aplikasi dari nol sekaligus.
2. Tempatkan router modern di depan aplikasi lama.
3. Alihkan rute per rute dari skrip lama ke controller/service baru.
4. Kode lama secara bertahap menyusut hingga seluruh sistem sepenuhnya berjalan di arsitektur baru.

---

## 2. Fitur Modern PHP 8.x yang Wajib Diterapkan

| Pola Kode Lama (PHP 5/7) | Fitur Modern PHP 8.1 / 8.2 / 8.3 | Manfaat |
| :--- | :--- | :--- |
| Deklarasi properti berulang di constructor | **Constructor Property Promotion** | Memangkas boilerplate class hingga 60% |
| Pengecekan null bertingkat `if ($user && $user->profile)` | **Nullsafe Operator (`?->`)** | Menghilangkan error fatal `Call to a member function on null` |
| Percabangan `switch-case` panjang | **Match Expression** | Tipe ketat, mengembalikan nilai langsung, bebas `break` |
| Class helper konstan untuk status | **Backed Enums (`enum Status: string`)** | Validasi tipe compile-time murni |
| Return type manual `mixed` atau ketiadaan tipe | **Typed Properties & Union Types (`string\|int`)** | Mencegah bug type-juggling |

---

## 3. Katalog Migrasi Kode (Before vs After)

### Kasus 1: Modernisasi Constructor & Null Handling

#### ❌ Legacy Style (PHP 7):
```php
class OrderNotifier {
    private $mailer;
    private $logger;

    public function __construct(Mailer $mailer, Logger $logger) {
        $this->mailer = $mailer;
        $this->logger = $logger;
    }

    public function getCustomerCity($order) {
        if ($order !== null) {
            $customer = $order->getCustomer();
            if ($customer !== null) {
                $address = $customer->getAddress();
                if ($address !== null) {
                    return $address->getCity();
                }
            }
        }
        return 'Unknown';
    }
}
```

#### ✅ Modern Style (PHP 8.2+):
```php
class OrderNotifier {
    // Constructor Property Promotion
    public function __construct(
        private readonly Mailer $mailer,
        private readonly Logger $logger
    ) {}

    // Nullsafe Operator
    public function getCustomerCity(?Order $order): string {
        return $order?->getCustomer()?->getAddress()?->getCity() ?? 'Unknown';
    }
}
```

---

### Kasus 2: Menghapus Fungsi-Fungsi Usang (Deprecated Functions)

| Fungsi Usang | Alternatif Modern PHP 8+ |
| :--- | :--- |
| `mysql_connect()` / `mysql_query()` | `PDO` atau `mysqli` dengan Prepared Statements |
| `each($array)` | Perulangan `foreach ($array as $key => $val)` |
| `create_function(...)` | Anonymous Functions / Arrow Functions `fn($x) => $x * 2` |
| `utf8_encode()` / `utf8_decode()` | `mb_convert_encoding()` |
| `get_magic_quotes_gpc()` | Hapus pengecekan (telah dihapus permanen di PHP modern) |

---

### Kasus 3: Transformasi dari Skrip Prosedural ke Service Class

#### ❌ Legacy Procedural (`save_invoice.php`):
```php
<?php
// Skrip panjang mencampuradukkan koneksi DB, validasi, dan HTML
require 'db.php';
$id = $_POST['id'];
$amount = $_POST['amount'];
$conn = mysqli_connect("localhost", "root", "", "app");
$sql = "UPDATE invoices SET amount = '$amount' WHERE id = '$id'";
mysqli_query($conn, $sql);
echo "Sukses disimpan! <a href='index.php'>Kembali</a>";
?>
```

#### ✅ Modern Clean Architecture:
1. **FormRequest**: Menangani validasi input secara terisolasi.
2. **Service Class**: Menangani pembaruan data dalam transaksi.
3. **Controller**: Mengembalikan respon JSON atau View dengan pesan flash:

```php
// app/Services/InvoiceService.php
namespace App\Services;

use App\Models\Invoice;

class InvoiceService {
    public function updateInvoiceAmount(int $id, float $amount): Invoice {
        $invoice = Invoice::findOrFail($id);
        $invoice->update(['amount' => $amount]);
        return $invoice;
    }
}
```

---

## 4. Checklist Eksekusi Modernisasi Legacy Code

- [ ] Mengidentifikasi fungsi-fungsi deprecated yang akan memicu error fatal di PHP 8.x.
- [ ] Mengonversi variabel global (`global $conn;`) menjadi dependency injection.
- [ ] Mengaktifkan type hinting pada parameter method dan tipe kembalian.
- [ ] Mengganti perbandingan longgar dengan strict comparison (`===`).
- [ ] Mengisolasi skrip prosedural ke dalam Controller dan Service yang teruji.
