---
name: laravel-backend
description: >-
  Architect and build robust, scalable backend systems using the Laravel Framework,
  covering Eloquent ORM, Queues, Jobs, Events, Notifications, and API Resources.
---

# Laravel Backend Framework Specialist (`laravel-backend`)

Skill ini digunakan untuk merancang dan membangun arsitektur backend enterprise (*production-grade backend*) menggunakan **Laravel Framework (v10 / v11+)**, mencakup pemodelan data relasional Eloquent, sistem antrean asinkron (*Queues & Jobs*), penanganan event terdistribusi (*Events & Listeners*), notifikasi multi-kanal, dan transformasi API Resource.

---

## 1. Fondasi Arsitektur Backend Laravel

```
[HTTP Request / Webhooks / Console CLI]
                  │
                  ▼
         [Middleware Pipeline]
                  │
                  ▼
         [Controllers / Actions]
                  │
                  ├── [FormRequest Validation]
                  ├── [Domain Services & Transactions]
                  │          │
                  │          ├── [Eloquent ORM & Scopes]
                  │          └── [External API Clients]
                  │
                  ├── [Queue Jobs / Asynchronous Workers]
                  └── [API JsonResource / Blade Response]
```

---

## 2. Pola Implementasi Backend Kunci (Production Recipes)

### Resep 1: Transactional Service Layer dengan Event Dispatching
Menjamin seluruh mutasi data berjalan atomik (ACID):

```php
<?php

declare(strict_types=1);

namespace App\Services;

use App\Events\OrderPlacedEvent;
use App\Models\Order;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class CheckoutService
{
    /**
     * Memproses checkout pengguna di dalam transaksi database yang aman.
     */
    public function processCheckout(User $user, array $cartItems, string $paymentMethod): Order
    {
        return DB::transaction(function () use ($user, $cartItems, $paymentMethod) {
            $totalAmount = 0;

            // 1. Kunci baris stok produk untuk mencegah race condition (pembelian ganda)
            foreach ($cartItems as $item) {
                $product = DB::table('products')
                    ->where('id', $item['product_id'])
                    ->lockForUpdate()
                    ->first();

                if ($product->stock < $item['quantity']) {
                    throw new \DomainException("Stok tidak mencukupi untuk: {$product->name}");
                }

                $totalAmount += $product->price * $item['quantity'];

                // Potong stok
                DB::table('products')->where('id', $item['product_id'])->decrement('stock', $item['quantity']);
            }

            // 2. Buat record Order utama
            $order = Order::create([
                'user_id'        => $user->id,
                'total_amount'   => $totalAmount,
                'payment_method' => $paymentMethod,
                'status'         => 'PENDING',
            ]);

            // 3. Simpan item detail
            foreach ($cartItems as $item) {
                $order->items()->create([
                    'product_id' => $item['product_id'],
                    'quantity'   => $item['quantity'],
                    'unit_price' => $item['price'],
                ]);
            }

            // 4. Dispatch Event asinkron (dikirim ke queue)
            OrderPlacedEvent::dispatch($order);

            Log::info("Pesanan baru berhasil diproses", ['order_id' => $order->id]);

            return $order;
        });
    }
}
```

---

### Resep 2: Asynchronous Queue Job dengan Retry & Exponential Backoff
Memproses tugas berat di latar belakang tanpa menghambat respon HTTP pengguna:

```php
<?php

declare(strict_types=1);

namespace App\Jobs;

use App\Models\Order;
use App\Services\InvoicePdfGenerator;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Mail;

class GenerateAndSendInvoiceJob implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    /**
     * Batas percobaan ulang jika terjadi kegagalan jaringan.
     */
    public int $tries = 3;

    /**
     * Waktu jeda bertingkat (exponential backoff) dalam hitungan detik.
     */
    public array $backoff = [30, 120, 300];

    public function __construct(public Order $order) {}

    public function handle(InvoicePdfGenerator $pdfGenerator): void
    {
        // 1. Generate PDF invoice
        $pdfPath = $pdfGenerator->generate($this->order);

        // 2. Kirim email bukti pembelian beserta lampiran invoice
        Mail::to($this->order->user->email)->send(
            new \App\Mail\OrderInvoiceMail($this->order, $pdfPath)
        );
    }
}
```

---

### Resep 3: Multi-Channel Notification (Database + Mail + WhatsApp)
Sistem notifikasi terpusat yang mengirim pesan ke beberapa saluran sekaligus:

```php
<?php

declare(strict_types=1);

namespace App\Notifications;

use App\Models\Order;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

class OrderStatusUpdatedNotification extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(public Order $order) {}

    public function via(object $notifiable): array
    {
        return ['mail', 'database'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        return (new MailMessage)
            ->subject("Status Pesanan #{$this->order->id} Diperbarui")
            ->line("Status pesanan Anda saat ini adalah: {$this->order->status}")
            ->action('Lihat Detail Pesanan', url("/orders/{$this->order->id}"));
    }

    public function toDatabase(object $notifiable): array
    {
        return [
            'order_id' => $this->order->id,
            'status'   => $this->order->status,
            'message'  => "Pesanan #{$this->order->id} kini berstatus {$this->order->status}",
        ];
    }
}
```

---

## 3. Best Practices Rekayasa Backend Laravel

1. **Gunakan Eager Loading untuk Mengatasi N+1 Query Problem**: Selalu sertakan relasi yang dibutuhkan saat mengambil koleksi: `Order::with(['items.product', 'user'])->get()`.
2. **Hindari Logic di Controller (Skinny Controller)**: Controller hanya bertugas memvalidasi request, memanggil service layer, dan mengembalikan response resource.
3. **Penyimpanan Objek Terisolasi**: Gunakan disk abstraction `Storage::disk('s3')` ketimbang fungsi native PHP filesystem agar mudah bermigrasi antar provider hosting.
