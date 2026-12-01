---
name: idor-access-control
description: >-
  Audit Insecure Direct Object References (IDOR), Broken Object Level Authorization
  (BOLA), horizontal/vertical privilege escalation, and multi-tenant data isolation
  in PHP, REST APIs, and Laravel applications.
---

# IDOR & Access Control Auditor (`idor-access-control`)

Skill ini digunakan untuk mengaudit, mendeteksi, dan memperbaiki kerentanan **Insecure Direct Object Reference (IDOR)**, **Broken Object Level Authorization (BOLA - CWE-639 / OWASP Top 10 A01:2021)**, eskalasi hak akses horizontal/vertikal, dan isolasi data antar pengguna/tenant.

---

## 1. Lingkup Audit & Prioritas

- **Prioritas**: `P0 (Critical)`
- **Target Kerentanan**:
  - Horizontal Privilege Escalation (User A mengakses / mengubah data User B via manipulasi ID).
  - Vertical Privilege Escalation (User biasa mengakses data atau fungsi milik Admin).
  - Multi-Tenant Boundary Bypass (kebocoran data organisasi / tenant lain karena query tidak memfilter `tenant_id` / `org_id`).
  - Mass Parameter Tampering / Overposting pada mutasi resource (`PUT /api/orders/{id}`).
  - Direct Sequential ID Leaks (eksploitasi auto-increment ID untuk enumeration data).

---

## 2. Pola Rawan (Vulnerable Sinks) & Red Flags

### A. Pola Pencarian di Laravel
| Pola Kode | Lokasi Masalah | Risiko |
| :--- | :--- | :--- |
| `Model::find($id)` / `findOrFail($id)` | Controller method (show, update, destroy) | Mengambil record tanpa memeriksa kepemilikan pengguna saat ini (`auth()->id()`) |
| Route Model Binding tanpa Policy | `public function show(Order $order)` | Jika tidak ada `authorize()` atau scoped binding, user manapun bisa melihat order siapapun |
| `$request->all()` pada model update | `$order->update($request->all())` | Mass assignment memungkinkan manipulasi field `user_id` atau `status` |
| Mengabaikan Tenant Scope | `DB::table('invoices')->where('id', $id)` | Tidak ada filter `tenant_id` |

### B. Pola Pencarian di PHP Native
| Pola Kode | Risiko |
| :--- | :--- |
| `SELECT * FROM invoices WHERE id = :id` | Tidak memvalidasi `AND user_id = :session_user_id` |
| `UPDATE profiles SET bio = :bio WHERE id = :id` | Siapapun dapat mengupdate profil user lain hanya dengan mengganti parameter `id` di URL atau form |
| `DELETE FROM files WHERE file_id = :id` | Penghapusan file tanpa pengecekan owner |

---

## 3. Langkah-Langkah Prosedur Audit

### Langkah 1: Pemetaan Endpoint Berbasis Resource ID
1. Catat semua rute yang menerima parameter identifier:
   - Contoh: `GET /invoices/{id}`, `POST /orders/{id}/cancel`, `PUT /users/{id}`, `GET /download.php?file_id=123`.
2. Klasifikasikan setiap endpoint berdasarkan operasi CRUD:
   - Read (`show`, `index`, `download`)
   - Update (`edit`, `update`, `patch`)
   - Delete (`destroy`, `delete`)

### Langkah 2: Evaluasi Kepemilikan Data (Ownership Verification)
1. Periksa apakah kode melakukan query langsung dengan ID input:
   - *Apakah query membatasi hasil ke user yang sedang login?*
2. Periksa apakah sistem memiliki otorisasi berbasis Policy, Gate, atau middleware kepemilikan.
3. Uji skenario multi-tenant: *Apakah data dari Tenant A dapat diakses oleh user Tenant B jika ID diketahui?*

---

## 4. Pola Remediasi & Standar Perbaikan (Before vs After)

### Kasus 1: Laravel Route Model Binding dengan Policy (Direkomendasikan)

#### ❌ Vulnerable:
```php
class OrderController extends Controller
{
    public function show(Order $order)
    {
        // RENTAN: Siapa pun yang login bisa melihat $order milik user lain!
        return response()->json($order);
    }
}
```

#### ✅ Secure (Menggunakan Laravel Policy):
```php
// app/Policies/OrderPolicy.php
class OrderPolicy
{
    public function view(User $user, Order $order): bool
    {
        // Pastikan hanya pemilik order atau admin yang diizinkan
        return $user->id === $order->user_id || $user->hasRole('admin');
    }
}

// app/Http/Controllers/OrderController.php
class OrderController extends Controller
{
    public function show(Order $order)
    {
        // AMAN: Validasi otorisasi sebelum menampilkan data
        $this->authorize('view', $order);

        return response()->json($order);
    }
}
```

---

### Kasus 2: Scoped Eloquent Query (Ownership Scoping)

#### ❌ Vulnerable:
```php
public function update(Request $request, $id)
{
    // RENTAN: Mencari invoice langsung berdasarkan ID tanpa filter user
    $invoice = Invoice::findOrFail($id);
    $invoice->update($request->validated());
    return response()->json($invoice);
}
```

#### ✅ Secure (Query Scoped ke User Login):
```php
public function update(Request $request, $id)
{
    // AMAN: Batasi pencarian hanya pada invoice milik user yang sedang aktif
    $invoice = $request->user()->invoices()->findOrFail($id);
    
    // Pastikan hanya field yang diizinkan yang dapat diperbarui
    $invoice->update($request->only(['description', 'notes']));
    
    return response()->json($invoice);
}
```

---

### Kasus 3: PHP Native Direct Query Verification

#### ❌ Vulnerable:
```php
// RENTAN: Menghapus data hanya berdasarkan id dari query string
$id = (int)$_GET['id'];
$stmt = $pdo->prepare("DELETE FROM documents WHERE id = :id");
$stmt->execute(['id' => $id]);
```

#### ✅ Secure:
```php
// AMAN: Wajib menyertakan user_id dari sesi aktif
session_start();
if (empty($_SESSION['user_id'])) {
    http_response_code(401);
    die('Unauthorized');
}

$id = (int)$_GET['id'];
$userId = (int)$_SESSION['user_id'];

// Pastikan query hanya mengeksekusi jika ID dan user_id cocok
$stmt = $pdo->prepare("DELETE FROM documents WHERE id = :id AND user_id = :user_id");
$stmt->execute(['id' => $id, 'user_id' => $userId]);

if ($stmt->rowCount() === 0) {
    http_response_code(404);
    die('Dokumen tidak ditemukan atau Anda tidak memiliki hak akses.');
}
```

---

### Kasus 4: Multi-Tenant Global Scope (Laravel)

Untuk arsitektur SaaS multi-tenant, gunakan Global Scope agar setiap query secara otomatis terfilter berdasarkan tenant pengguna aktif:

```php
// app/Models/Scopes/TenantScope.php
namespace App\Models\Scopes;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Scope;
use Illuminate\Support\Facades\Auth;

class TenantScope implements Scope
{
    public function apply(Builder $builder, Model $model): void
    {
        if (Auth::check() && Auth::user()->tenant_id) {
            $builder->where($model->getTable() . '.tenant_id', Auth::user()->tenant_id);
        }
    }
}
```

---

## 5. Checklist Verifikasi IDOR

- [ ] Semua endpoint yang memuat atau memodifikasi data berdasarkan ID memverifikasi kepemilikan pengguna aktif (`user_id`).
- [ ] Controller menggunakan `$this->authorize()` atau `Gate::authorize()` sebelum mengeksekusi aksi.
- [ ] Relasi model digunakan langsung dari instance user login jika memungkinkan: `$request->user()->items()->findOrFail($id)`.
- [ ] Mutasi resource (`update`, `delete`) membatasi field yang dapat diedit dan tidak mengizinkan penimpaan kolom `user_id` atau `tenant_id`.
- [ ] Penggunaan UUID v4 atau ULID sebagai public identifier untuk mencegah prediksi dan enumerasi sequential ID.
- [ ] Pengujian automated test dibuat untuk skenario:
  - User A mencoba membaca data User B -> Menghasilkan `403 Forbidden` atau `404 Not Found`.
  - User A mencoba mengupdate/menghapus data User B -> Menghasilkan `403 Forbidden` atau `404 Not Found`.
