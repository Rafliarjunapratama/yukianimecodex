---
name: codebase-mapper
description: >-
  Generate comprehensive architectural maps of relationships, dependencies,
  class hierarchies, function call graphs, and module interactions across a codebase.
---

# Codebase Mapper (`codebase-mapper`)

Skill ini digunakan untuk memetakan topologi kode sumber (*code topology*), menganalisis relasi antar file, hierarki class, grafik pemanggilan function (*call graph*), serta batas-batas dependensi antar modul menggunakan diagram dan pemodelan arsitektur visual.

---

## 1. Tujuan Utama & Kapabilitas

- **Membuat Peta Dependensi**: Mengetahui file mana yang bergantung pada file lain (*imports, namespaces, use statements*).
- **Hierarki Class & Interface**: Memetakan struktur *Inheritance* (extends), implementasi *Interface* (implements), dan penggunaan *Traits*.
- **Grafik Aliran Data Komponen**: Memetakan bagaimana Controller berinteraksi dengan Service, Repository, Event, dan Model.
- **Visualisasi Mermaid**: Menghasilkan diagram relasi komponen, sequence diagram, atau entity-relationship yang siap dirender di markdown.
- **Deteksi Orphan Code**: Mengidentifikasi file, class, atau function yang tidak pernah dipanggil di mana pun (*dead code*).

---

## 2. Metodologi Pemetaan Relasi

### A. Lapisan Dependensi Arsitektural (Layering Map)
Pastikan pemetaan mematuhi arah aliran dependensi yang sehat:
```
[User Interface / Controllers]
         │  (bergantung pada)
         ▼
[Application Services / Use Cases]
         │  (bergantung pada)
         ▼
[Domain Models / Entities & Contracts]
         ▲
         │  (mengimplementasikan)
[Infrastructure / Database / External APIs]
```

### B. Pola Pemetaan Berkas Berdasarkan Framework (Laravel)

1. **Routing -> Controller Binding**:
   - `Route::get('/orders', [OrderController::class, 'index'])`
2. **Controller -> Service/Action Binding**:
   - `OrderController` menginjeksi `CreateOrderService`
3. **Service -> Model / Repository**:
   - `CreateOrderService` memanggil `Order::create(...)` dan men-trigger `OrderCreatedEvent`
4. **Event -> Listeners / Jobs**:
   - `OrderCreatedEvent` ditangani oleh `SendOrderInvoiceNotification` (Queue Worker)

---

## 3. Template Pemetaan dengan Diagram Mermaid

Gunakan diagram Mermaid untuk memberikan gambaran mental yang jelas kepada pengembang:

### Contoh 1: Flowchart Relasi Modul
```mermaid
flowchart TD
    Route["routes/api.php"] --> Controller["OrderController"]
    Controller --> Validator["StoreOrderRequest"]
    Controller --> Service["OrderProcessingService"]
    Service --> Repo["OrderRepositoryInterface"]
    Repo --> Model["Order Model (Eloquent)"]
    Service --> Payment["PaymentGatewayClient (Stripe)"]
    Service --> Event["OrderPlacedEvent"]
    Event --> Listener["SendConfirmationEmail"]
```

### Contoh 2: Class & Interface Inheritance Diagram
```mermaid
classDiagram
    class Authenticatable {
        <<Contract>>
        +getAuthIdentifier()
        +getAuthPassword()
    }
    class User {
        +int id
        +string name
        +string email
        +roles()
        +hasPermission(perm)
    }
    class Customer {
        +orders()
        +loyaltyPoints
    }
    class AdminUser {
        +auditLogs()
        +managePermissions()
    }

    Authenticatable <|.. User
    User <|-- Customer
    User <|-- AdminUser
```

### Contoh 3: Sequence Diagram Alur Bisnis
```mermaid
sequenceDiagram
    autonumber
    actor Customer
    participant API as OrderController
    participant Service as CheckoutService
    participant DB as Database (MySQL)
    participant Gateway as Midtrans/Stripe

    Customer->>API: POST /api/checkout (Payload)
    API->>Service: processCheckout(DTO)
    Service->>DB: Check Stock & Lock Rows
    Service->>Gateway: Create Charge Token
    Gateway-->>Service: Return Charge URL
    Service->>DB: INSERT into orders (status: PENDING)
    Service-->>API: Order Created Response
    API-->>Customer: 201 Created { invoice_url }
```

---

## 4. Matriks Inventarisasi Relasi Modul

Sajikan ringkasan relasi dalam bentuk tabel matriks untuk dokumentasi teknis:

| Modul / Komponen | Komponen yang Dipanggil (Dependencies) | Dipanggil Oleh (Consumers) | Event / Side Effects |
| :--- | :--- | :--- | :--- |
| `AuthController` | `LoginRequest`, `AuthService` | `routes/web.php` | Regenerate Session ID |
| `OrderService` | `PaymentGateway`, `OrderModel`, `StockManager` | `OrderController`, `WebhookController` | Trigger `OrderPlaced` Event |
| `UserRepository` | `UserModel`, `DatabaseConnection` | `UserService`, `AdminController` | Tidak ada |

---

## 5. Checklist Pemetaan Codebase

- [ ] Memetakan semua file controller dan menghubungkannya dengan rute yang sesuai.
- [ ] Mengidentifikasi ketergantungan antar class (*dependency injection* dan *imports*).
- [ ] Menyediakan diagram relasi komponen dengan sintaks Mermaid yang valid.
- [ ] Memverifikasi tidak adanya ketergantungan melingkar (*circular dependency*).
- [ ] Mencatat event, listener, dan job antrean yang dipicu secara asinkron.
