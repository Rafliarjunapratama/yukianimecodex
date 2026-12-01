---
name: authorization-rbac
description: >-
  Audit Role-Based Access Control (RBAC), Attribute-Based Access Control (ABAC),
  admin/user privilege boundaries, authorization middleware, Gates, Policies,
  and prevent vertical privilege escalation in PHP and Laravel applications.
---

# Authorization & RBAC Auditor (`authorization-rbac`)

Skill ini digunakan untuk mengaudit arsitektur **Role-Based Access Control (RBAC)** dan **Hak Otorisasi (CWE-285 / OWASP Top 10 A01:2021 - Broken Access Control)**, memastikan pemisahan batas kewenangan yang ketat antara peran seperti `Guest`, `User`, `Staff`, `Admin`, dan `Superadmin`.

---

## 1. Lingkup Audit & Prioritas

- **Prioritas**: `P0 (Critical)`
- **Target Kerentanan**:
  - Vertical Privilege Escalation (pengguna biasa memperoleh akses ke fungsionalitas admin/superadmin).
  - Missing Authorization Check pada Controller methods / API endpoints sensitif.
  - Client-Side Only Checks (hanya menyembunyikan tombol UI di frontend, tetapi endpoint backend tetap terbuka).
  - Mass Assignment pada field role (misal: penyerang mengirimkan `{"role": "admin"}` saat registrasi atau update profil).
  - Pemeriksaan peran yang rapuh (hardcoded string comparison `role == 'admin'`, loose comparison `==`, atau typo).
  - Ketiadaan perlindungan pada aksi hierarkis (misal: Admin biasa menghapus akun Superadmin).

---

## 2. Pola Rawan (Vulnerable Patterns) & Red Flags

| Pola Masalah | Contoh Kode Rawan | Dampak |
| :--- | :--- | :--- |
| **Mass Assignment Role** | `$user->update($request->all());` di mana `$fillable = ['name', 'email', 'role'];` | User dapat mempromosikan dirinya sendiri menjadi `admin` |
| **Missing Middleware** | Rute `/admin/settings` tidak dilindungi middleware `role` / `can` | Siapapun yang tahu URL bisa mengakses fungsi internal |
| **Loose Role Comparison** | `if ($user->role == 0)` di mana `0 == "admin"` adalah `true` di PHP 7 | Akses bypass karena PHP type juggling |
| **Client-Trusting Action** | Menjalankan aksi sensitif tanpa cek backend: `DB::delete('users', ['id' => $targetId])` | User biasa dapat memanggil endpoint penghapusan via Postman/Curl |
| **Pemeriksaan Hanya di View** | `@if(auth()->user()->isAdmin()) ... @endif` tetapi rute target tidak dicek | Frontend menyembunyikan UI, tapi backend API tidak memverifikasi |

---

## 3. Langkah-Langkah Prosedur Audit

### Langkah 1: Audit Definisi Rute & Middleware
1. Periksa file routing (`routes/web.php`, `routes/api.php`):
   - Apakah semua rute di bawah prefix `/admin`, `/dashboard`, `/manage` dibungkus dalam middleware otorisasi yang valid?
   - Contoh aman: `Route::middleware(['auth', 'role:admin'])->group(...)`.
2. Pastikan tidak ada rute sensitif yang "bocor" di luar grup middleware.

### Langkah 2: Audit Controller & Business Logic
1. Periksa apakah setiap aksi di Controller memvalidasi otorisasi:
   - Laravel: `$this->authorize('update', $targetUser)` atau `Gate::authorize(...)`.
2. Validasi aturan hierarki peran:
   - Apakah seorang `Admin` dapat mengedit atau menghapus `Superadmin`?
   - Apakah pengguna dapat mengubah role miliknya sendiri?

### Langkah 3: Audit Mass Assignment pada Model Pengguna
1. Buka model `User.php`.
2. Cek properti `$fillable` dan `$guarded`.
3. **Peringatan**: Kolom `role`, `role_id`, `is_admin`, `is_superadmin`, `permissions` **TIDAK BOLEH** ada di dalam `$fillable` yang menerima input form publik.

---

## 4. Pola Remediasi & Standar Perbaikan (Before vs After)

### Kasus 1: Pencegahan Mass Assignment Role

#### ❌ Vulnerable:
```php
// app/Models/User.php
protected $fillable = ['name', 'email', 'password', 'role', 'is_admin'];

// Controller:
public function updateProfile(Request $request)
{
    // RENTAN: User mengirim form dengan field role=superadmin
    auth()->user()->update($request->all());
    return back();
}
```

#### ✅ Secure:
```php
// app/Models/User.php
// role & is_admin DIKELUARKAN dari fillable publik
protected $fillable = ['name', 'email', 'password'];

// Controller Publik:
public function updateProfile(Request $request)
{
    // Hanya izinkan field tertentu
    $validated = $request->validate([
        'name' => 'required|string|max:255',
        'email' => 'required|email|max:255|unique:users,email,' . auth()->id(),
    ]);

    auth()->user()->update($validated);
    return back();
}

// Controller Khusus Superadmin (Untuk Mengubah Role):
public function updateUserRole(Request $request, User $targetUser)
{
    // Hanya Superadmin yang boleh mengubah role orang lain
    $this->authorize('manage-roles');

    $request->validate([
        'role' => 'required|in:user,staff,admin'
    ]);

    // Cegah admin mengubah role Superadmin
    if ($targetUser->is_superadmin) {
        abort(403, 'Tidak dapat mengubah role Superadmin.');
    }

    $targetUser->role = $request->input('role');
    $targetUser->save();

    return response()->json(['message' => 'Role berhasil diperbarui']);
}
```

---

### Kasus 2: Implementasi Laravel Middleware & Policy

#### ❌ Vulnerable (Hardcoded String Check):
```php
public function destroy(User $user)
{
    // RENTAN: Pemeriksaan longgar, rawan eskalasi atau bypass
    if (auth()->user()->role == 'admin') {
        $user->delete();
    }
}
```

#### ✅ Secure (Granular Laravel Policy):
```php
// app/Policies/UserPolicy.php
class UserPolicy
{
    // Superadmin bypass (opsional via Gate::before)
    public function before(User $user, string $ability): ?bool
    {
        if ($user->role === 'superadmin') {
            return true;
        }
        return null;
    }

    public function delete(User $authUser, User $targetUser): bool
    {
        // 1. User biasa tidak boleh menghapus user lain
        if ($authUser->role !== 'admin') {
            return false;
        }

        // 2. Admin tidak boleh menghapus akun dirinya sendiri
        if ($authUser->id === $targetUser->id) {
            return false;
        }

        // 3. Admin tidak boleh menghapus sesama Admin atau Superadmin
        if (in_array($targetUser->role, ['admin', 'superadmin'], true)) {
            return false;
        }

        return true;
    }
}

// app/Http/Controllers/UserController.php
public function destroy(User $user)
{
    $this->authorize('delete', $user);

    $user->delete();
    return response()->json(['message' => 'User berhasil dihapus']);
}
```

---

### Kasus 3: RBAC Native PHP (Clean Architecture)

```php
class AccessControl
{
    private const ROLE_PERMISSIONS = [
        'superadmin' => ['user.create', 'user.read', 'user.update', 'user.delete', 'system.settings'],
        'admin'      => ['user.create', 'user.read', 'user.update'],
        'user'       => ['profile.read', 'profile.update']
    ];

    public static function can(string $role, string $permission): bool
    {
        $perms = self::ROLE_PERMISSIONS[$role] ?? [];
        return in_array($permission, $perms, true);
    }

    public static function enforce(string $permission): void
    {
        if (empty($_SESSION['user_role'])) {
            http_response_code(401);
            die(json_encode(['error' => 'Unauthenticated']));
        }

        if (!self::can($_SESSION['user_role'], $permission)) {
            http_response_code(403);
            die(json_encode(['error' => 'Forbidden: Akses ditolak']));
        }
    }
}

// Penggunaan pada endpoint API native:
AccessControl::enforce('user.delete');
// Logika penghapusan...
```

---

## 5. Checklist Verifikasi Otorisasi & RBAC

- [ ] Seluruh endpoint admin/superadmin dilindungi middleware otorisasi server-side.
- [ ] Pemeriksaan otorisasi dilakukan di backend, bukan hanya di antarmuka frontend (Blade/JS).
- [ ] Kolom sensitif peran (`role`, `is_admin`, dll.) terlindungi dari Mass Assignment.
- [ ] Logika otorisasi memvalidasi hierarki (Admin tidak dapat memodifikasi Superadmin atau diri sendiri).
- [ ] Perbandingan string menggunakan tipe ketat (`===` atau `in_array(..., true)`).
- [ ] Setiap aksi mutasi (`store`, `update`, `destroy`) memiliki evaluasi Gate / Policy yang eksplisit.
- [ ] Akses yang ditolak selalu mengembalikan respons `403 Forbidden` (atau `404 Not Found` jika ingin menyembunyikan eksistensi resource).
