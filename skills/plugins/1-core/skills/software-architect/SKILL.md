---
name: software-architect
description: >-
  Design and enforce robust software architectures (Clean Architecture, Hexagonal,
  Domain-Driven Design, Layered MVC, Modular Monolith), design patterns, and SOLID principles.
---

# Software Architecture Designer (`software-architect`)

Skill ini digunakan untuk merancang struktur aplikasi tingkat tinggi (*high-level architecture*), menetapkan batas-batas modul (*module boundaries*), memilih pola desain (*design patterns*), menegakkan prinsip **SOLID**, dan membuat keputusan arsitektur sistem (**Architecture Decision Records - ADR**).

---

## 1. Pilihan Pola Arsitektur Sistem

Pilih arsitektur yang paling tepat sesuai skala dan kompleksitas proyek:

| Gaya Arsitektur | Kapan Digunakan | Kelebihan | Risiko / Kompleksitas |
| :--- | :--- | :--- | :--- |
| **Layered MVC** | Proyek kecil hingga menengah, CRUD standar | Cepat dikembangkan, struktur intuitif bagi tim | Controller rawan menjadi *God Object* (terlalu gemuk) |
| **Clean Architecture / Hexagonal** | Logika bisnis kompleks, umur proyek panjang, sering ganti driver/vendor | Domain bisnis murni terisolasi dari framework dan database | Banyak boilerplate (interface, DTO, presenter) |
| **Modular Monolith** | Proyek besar dikerjakan beberapa tim, persiapan migrasi microservices | Batas domain jelas, deploy tetap satu unit | Perlu disiplin ketat agar tidak saling panggil sembarangan |
| **Event-Driven Architecture** | Alur asynchronous berat (notifikasi, pemrosesan video, log audit) | Skalabilitas tinggi, tidak saling memblokir (loose coupling) | Menelusuri alur debugging lebih kompleks (*event tracing*) |

---

## 2. Penegakan Prinsip SOLID dalam Praktik

1. **S - Single Responsibility Principle (SRP)**:
   - *Satu class hanya boleh memiliki satu alasan untuk berubah.*
   - Pisahkan Controller: Controller hanya menangani HTTP request/response. Logika perhitungan pajak dipindahkan ke `TaxCalculatorService`.
2. **O - Open/Closed Principle (OCP)**:
   - *Terbuka untuk ekstensi, tertutup untuk modifikasi.*
   - Gunakan interface untuk provider pembayaran: Menambah gateway baru (PayPal) tidak boleh mengubah kode gateway lama (Stripe).
3. **L - Liskov Substitution Principle (LSP)**:
   - *Subclass harus dapat menggantikan Superclass tanpa merusak sistem.*
   - Semua implementasi `NotificationChannelInterface` harus mematuhi method `send()` tanpa melempar exception tak terduga.
4. **I - Interface Segregation Principle (ISP)**:
   - *Jangan memaksa class mengimplementasikan method yang tidak diperlukannya.*
   - Pecah interface besar menjadi interface kecil: Pisahkan `ReadableRepository` dan `WritableRepository`.
5. **D - Dependency Inversion Principle (DIP)**:
   - *Modul tingkat tinggi tidak boleh bergantung pada modul tingkat rendah. Keduanya harus bergantung pada abstraksi.*
   - Controller menginjeksi `UserRepositoryInterface`, bukan class konkret `MySqlUserRepository`.

---

## 3. Toolkit Pola Desain (Design Patterns) Populer

### A. Repository Pattern & Service Layer
Memisahkan logika bisnis dari penyimpanan data:
```php
// 1. Contract (Domain)
interface InvoiceRepositoryInterface {
    public function findPendingByUser(int $userId): Collection;
}

// 2. Implementation (Infrastructure)
class EloquentInvoiceRepository implements InvoiceRepositoryInterface {
    public function findPendingByUser(int $userId): Collection {
        return Invoice::where('user_id', $userId)->where('status', 'PENDING')->get();
    }
}

// 3. Service Layer (Application)
class PayInvoiceService {
    public function __construct(
        private InvoiceRepositoryInterface $invoiceRepo,
        private PaymentGatewayInterface $gateway
    ) {}

    public function execute(int $userId): void {
        $pending = $this->invoiceRepo->findPendingByUser($userId);
        // eksekusi logika pembayaran...
    }
}
```

### B. Strategy Pattern
Menghilangkan percabangan `if-else` atau `switch-case` yang panjang:
```php
interface DiscountStrategy {
    public function calculate(float $total): float;
}

class VIPDiscountStrategy implements DiscountStrategy {
    public function calculate(float $total): float {
        return $total * 0.8; // Diskon 20%
    }
}

class RegularDiscountStrategy implements DiscountStrategy {
    public function calculate(float $total): float {
        return $total * 0.95; // Diskon 5%
    }
}
```

---

## 4. Format Architecture Decision Record (ADR)

Setiap keputusan arsitektur penting harus dicatat dalam format ADR:

```markdown
# ADR-001: Penggunaan Pattern Repository dan Service Layer

## Status
Diterima (Accepted)

## Konteks & Masalah
Logika bisnis saat ini ditulis langsung di dalam Controller dan Model Eloquent, menyebabkan kesulitan dalam pengujian unit otomatis (*unit testing*) serta duplikasi query database di banyak endpoint.

## Keputusan yang Diambil
1. Memperkenalkan lapisan `app/Services/` untuk seluruh logika bisnis dan transaksi.
2. Memperkenalkan Interface Repository di `app/Repositories/Contracts/` untuk mengabstraksi query data.
3. Controller dilarang memanggil Model secara langsung untuk operasi mutasi.

## Konsekuensi
- **Positif**: Kode mudah diuji menggunakan mock interface, aturan bisnis terpusat di satu file.
- **Negatif**: Menambah jumlah berkas dan boilerplate kode untuk operasi CRUD sederhana.
```

---

## 5. Checklist Kualitas Arsitektur

- [ ] Tidak ada dependensi melingkar (*circular dependencies*) antar komponen.
- [ ] Controller tetap tipis (*thin controller*) dan hanya mengurus HTTP.
- [ ] Logika bisnis tidak bocor ke dalam template tampilan (Blade / HTML).
- [ ] Operasi yang membutuhkan waktu lama dialihkan ke background worker / queue.
- [ ] Komponen pihak ketiga (Third-party SDK) diisolasi di balik Adapter/Interface.
