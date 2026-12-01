---
name: code-refactor
description: >-
  Refactor and modernize existing code to improve readability, maintainability,
  performance, and reduce cognitive complexity while strictly preserving existing functionality.
---

# Code Refactoring Specialist (`code-refactor`)

Skill ini digunakan untuk merapikan, mengoptimalkan, dan meningkatkan kualitas struktur kode sumber (*code refactoring*) tanpa mengubah perilaku eksternal fungsionalitasnya (*behavior preservation*), menurunkan kompleksitas kognitif, serta mengeliminasi *code smells*.

---

## 1. Aturan Emas Refactoring (The Golden Rule)

> **"Jangan mengubah fungsionalitas saat melakukan refactoring."**

1. **Jalankan Test Sebelum Mulai**: Pastikan seluruh unit test / integration test berstatus hijau (*PASS*) sebelum menyentuh kode. Jika belum ada test, buat *characterization tests* terlebih dahulu.
2. **Langkah-Langkah Kecil**: Lakukan satu jenis refactoring pada satu waktu, jalankan test, lalu commit. Jangan mencampur refactoring dengan penambahan fitur baru.
3. **Red-Green-Refactor**: Perubahan harus dapat diverifikasi di setiap langkah.

---

## 2. Katalog Code Smells & Pola Solusinya

| Code Smell | Gejala Masalah | Pola Solusi Refactoring |
| :--- | :--- | :--- |
| **Arrow Anti-Pattern** | Percabangan `if-else` bersarang terlalu dalam (indented pyramid) | **Guard Clauses (Early Return)** |
| **Long Method / God Method** | Method memiliki lebih dari 40 baris dengan banyak tanggung jawab | **Extract Method / Extract Service** |
| **Duplicate Code (DRY Violation)** | Potongan logika yang sama diulang di beberapa controller | **Extract Helper / Shared Trait / Service** |
| **Magic Numbers / Strings** | Angka atau teks rahasia langsung ditulis di kode (`if ($status == 3)`) | **Replace with Enum or Constants** |
| **Feature Envy** | Satu class terus-menerus mengakses data milik class lain | **Move Method / Move Field** |
| **Primitive Obsession** | Menggunakan string untuk data terstruktur (misal: email, koordinat, uang) | **Introduce Value Object** |

---

## 3. Contoh Praktik Refactoring (Before vs After)

### Kasus 1: Mengeliminasi Percabangan Bersarang (Guard Clauses)

#### ❌ Before (Arrow Anti-Pattern - Kompleksitas Kognitif Tinggi):
```php
public function processOrder(Order $order, User $user)
{
    if ($user->isActive()) {
        if ($order->getStatus() === 'PENDING') {
            if ($order->getTotal() > 0) {
                if ($user->getBalance() >= $order->getTotal()) {
                    // Eksekusi pesanan
                    $user->deductBalance($order->getTotal());
                    $order->setStatus('PAID');
                    return true;
                } else {
                    throw new InsufficientBalanceException();
                }
            } else {
                throw new InvalidOrderTotalException();
            }
        } else {
            throw new OrderNotPendingException();
        }
    } else {
        throw new InactiveUserException();
    }
}
```

#### ✅ After (Clean Guard Clauses - Linear & Mudah Dibaca):
```php
public function processOrder(Order $order, User $user): bool
{
    // Validasi prasyarat di awal (Fail-Fast)
    if (!$user->isActive()) {
        throw new InactiveUserException();
    }

    if ($order->getStatus() !== 'PENDING') {
        throw new OrderNotPendingException();
    }

    if ($order->getTotal() <= 0) {
        throw new InvalidOrderTotalException();
    }

    if ($user->getBalance() < $order->getTotal()) {
        throw new InsufficientBalanceException();
    }

    // Jalur utama yang bersih tanpa lekukan
    $user->deductBalance($order->getTotal());
    $order->setStatus('PAID');

    return true;
}
```

---

### Kasus 2: Mengganti Magic Numbers dengan PHP 8.1 Enums

#### ❌ Before:
```php
class Ticket {
    public function setStatus(int $status) {
        // Apa arti 1? Apa arti 2? Apa arti 99?
        if ($status === 1) { ... }
        if ($status === 2) { ... }
    }
}
```

#### ✅ After:
```php
enum TicketStatus: string {
    case Open = 'open';
    case InProgress = 'in_progress';
    case Resolved = 'resolved';
    case Closed = 'closed';

    public function label(): string {
        return match($this) {
            self::Open => 'Menunggu Review',
            self::InProgress => 'Sedang Diproses',
            self::Resolved => 'Telah Diselesaikan',
            self::Closed => 'Ditutup',
        };
    }
}

class Ticket {
    public function setStatus(TicketStatus $status): void {
        // Terlindungi dari tipe salah dan memiliki arti yang jelas
        $this->status = $status;
    }
}
```

---

## 4. Checklist Eksekusi Refactoring

- [ ] Seluruh unit test otomatis lulus sebelum dan sesudah perubahan kode.
- [ ] Tidak ada perubahan pada antarmuka publik (*public API signatures*) atau tipe kembalian.
- [ ] Tingkat kompleksitas siklomatis (*Cyclomatic Complexity*) berhasil diturunkan.
- [ ] Nilai-nilai rahasia / magic values telah dipindahkan ke konstanta atau Enum.
- [ ] Penamaan variabel dan method menjadi lebih ekspresif (*self-documenting code*).
