---
name: code-generator
description: >-
  Generate production-grade, idiomatic code adhering strictly to existing project
  conventions, style guides (PSR-12, ESLint), typing standards, and architectural blueprints.
---

# Idiomatic Code Generator (`code-generator`)

Skill ini digunakan untuk membuat kode baru dengan kualitas siap produksi (*production-grade*), mematuhi gaya penulisan proyek yang sudah ada (*idiomatic code*), menegakkan standar penulisan (PSR-12, Strict Types), serta menghasilkan arsitektur kode yang teruji dan bersih.

---

## 1. Prinsip Utama Pembuatan Kode (Code Generation Manifesto)

1. **Cocokkan Gaya Proyek yang Ada**: Periksa selalu konvensi penamaan (camelCase vs snake_case), gaya penulisan kurung kurawal, dan pola penanganan error yang sudah berjalan di codebase. Jangan memaksakan gaya baru yang bertolak belakang.
2. **Ketik Kuat (Strict Typing)**: Gunakan `declare(strict_types=1);` dan deklarasikan tipe data pada setiap parameter function serta tipe return-nya.
3. **Fail-Safe & Defensif**: Lakukan validasi input di awal (*Guard Clauses*), jangan biarkan variabel bernilai `null` tanpa penanganan.
4. **Hindari Magic Numbers & Strings**: Gunakan konstanta atau Enum untuk nilai-nilai konfigurasi atau status.

---

## 2. Blueprint Pembuatan Komponen Standar (Laravel)

### Blueprint 1: FormRequest (Validasi Bersih)
```php
<?php

declare(strict_types=1);

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class StoreProductRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('create', Product::class);
    }

    public function rules(): array
    {
        return [
            'name'        => ['required', 'string', 'max:255'],
            'sku'         => ['required', 'string', 'alpha_dash', 'unique:products,sku'],
            'price'       => ['required', 'numeric', 'min:0'],
            'stock'       => ['required', 'integer', 'min:0'],
            'category_id' => ['required', 'exists:categories,id'],
        ];
    }
}
```

---

### Blueprint 2: Service Layer (Domain Logic & Transaction)
```php
<?php

declare(strict_types=1);

namespace App\Services;

use App\Models\Product;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class ProductService
{
    /**
     * Membuat produk baru di dalam database transaksi aman.
     */
    public function createProduct(array $data, int $authorId): Product
    {
        return DB::transaction(function () use ($data, $authorId) {
            $product = Product::create([
                ...$data,
                'created_by' => $authorId,
            ]);

            Log::info('Produk baru berhasil dibuat', ['product_id' => $product->id]);

            return $product;
        });
    }
}
```

---

### Blueprint 3: API Resource (Sanitized Output Transformer)
```php
<?php

declare(strict_types=1);

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class ProductResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id'          => $this->id,
            'name'        => $this->name,
            'sku'         => $this->sku,
            'price'       => (float) $this->price,
            'stock'       => (int) $this->stock,
            'category'    => new CategoryResource($this->whenLoaded('category')),
            'created_at'  => $this->created_at->toISOString(),
        ];
    }
}
```

---

### Blueprint 4: Automated Feature Test (PHPUnit / Pest)
```php
<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ProductCreationTest extends TestCase
{
    use RefreshDatabase;

    public function test_authenticated_admin_can_create_product(): void
    {
        $admin = User::factory()->create(['role' => 'admin']);

        $response = $this->actingAs($admin)->postJson('/api/v1/products', [
            'name'  => 'Mechanical Keyboard',
            'sku'   => 'KEY-MECH-01',
            'price' => 1250000,
            'stock' => 10,
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.name', 'Mechanical Keyboard');

        $this->assertDatabaseHas('products', [
            'sku' => 'KEY-MECH-01',
        ]);
    }
}
```

---

## 3. Checklist Kualitas Kode yang Dihasilkan

- [ ] Memiliki header `declare(strict_types=1);` jika menggunakan PHP modern.
- [ ] Semua parameter dan nilai return memiliki type hint yang presisi.
- [ ] Penamaan class, method, dan variabel mengikuti konvensi proyek (PSR-12).
- [ ] Bebas dari raw queries rawan dan mass assignment yang tidak terlindungi.
- [ ] Menangani kemungkinan exception atau error dengan graceful handling.
- [ ] Kode baru disertai kerangka test otomatis (*automated tests*).
