---
name: swagger-openapi
description: >-
  Design, document, and test RESTful APIs using Swagger and the OpenAPI 3.0/3.1 Specification,
  interactive Swagger UI, code annotations, and schema validation.
---

# Swagger & OpenAPI Documentation Specialist (`swagger-openapi`)

Skill ini digunakan untuk merancang spesifikasi antarmuka pemrograman aplikasi (**OpenAPI 3.0 / 3.1 Specification**), menghasilkan dokumentasi API interaktif menggunakan **Swagger UI**, menulis anotasi endpoint deklaratif pada backend (PHP/Laravel & Node.js/TypeScript), serta memvalidasi kontrak API (*contract testing*).

---

## 1. Komponen Utama Spesifikasi OpenAPI 3.1

- **`openapi`**: Versi spesifikasi OpenAPI yang digunakan (misal: `3.1.0`).
- **`info`**: Metadata API (Judul, deskripsi, versi, lisensi, kontak developer).
- **`servers`**: Daftar URL server lingkungan target (Local Development, Staging, Production).
- **`paths`**: Definisi rute endpoint (`/users/{id}`), metode HTTP (`get`, `post`), parameter, request body, dan respon.
- **`components/schemas`**: Skema model data yang dapat digunakan kembali (*reusable schemas*) berbasis standar JSON Schema.
- **`components/securitySchemes`**: Definisi mekanisme autentikasi (Bearer JWT, API Key, OAuth2).

---

## 2. Template Spesifikasi OpenAPI 3.1 Mandiri (`openapi.yaml`)

```yaml
openapi: 3.1.0
info:
  title: E-Commerce Storefront API
  version: 1.0.0
  description: Dokumentasi lengkap API transaksi dan katalog produk.
servers:
  - url: https://api.store.example.com/v1
    description: Production Server
  - url: http://localhost:8000/api/v1
    description: Local Sandbox

components:
  securitySchemes:
    BearerAuth:
      type: http
      scheme: bearer
      bearerFormat: JWT

  schemas:
    Product:
      type: object
      required:
        - id
        - name
        - price
      properties:
        id:
          type: string
          format: uuid
        name:
          type: string
          example: Mechanical Keyboard TKL
        price:
          type: number
          format: float
          example: 89.99
        stock:
          type: integer
          example: 15

paths:
  /products:
    get:
      summary: Mengambil daftar produk
      parameters:
        - name: category
          in: query
          required: false
          schema:
            type: string
      responses:
        '200':
          description: Daftar produk berhasil diambil
          content:
            application/json:
              schema:
                type: array
                items:
                  $ref: '#/components/schemas/Product'

    post:
      summary: Membuat produk baru (Admin Only)
      security:
        - BearerAuth: []
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [name, price]
              properties:
                name:
                  type: string
                price:
                  type: number
      responses:
        '201':
          description: Produk berhasil dibuat
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Product'
        '401':
          description: Tidak terotentikasi (Token tidak valid)
```

---

## 3. Integrasi Anotasi Swagger di Framework

### A. Di Laravel (Menggunakan Paket `DarkaOnLine/L5-Swagger`)

```bash
composer require "darkaonline/l5-swagger"
php artisan vendor:publish --provider "L5Swagger\L5SwaggerServiceProvider"
```

Contoh anotasi PHP Attributes / Docblocks pada Controller:
```php
namespace App\Http\Controllers;

use OpenApi\Attributes as OA;

#[OA\Info(title: "Payment Gateway API", version: "1.0.0")]
#[OA\SecurityScheme(securityScheme: "bearerAuth", type: "http", scheme: "bearer")]
class OrderController extends Controller
{
    #[OA\Get(
        path: "/api/orders/{id}",
        summary: "Detail Pesanan",
        security: [["bearerAuth" => []]],
        parameters: [
            new OA\Parameter(name: "id", in: "path", required: true, schema: new OA\Schema(type: "integer"))
        ],
        responses: [
            new OA\Response(response: 200, description: "Data pesanan ditemukan"),
            new OA\Response(response: 404, description: "Pesanan tidak ditemukan")
        ]
    )]
    public function show(int $id)
    {
        // ...
    }
}
```

Generate dokumentasi Swagger HTML:
```bash
php artisan l5-swagger:generate
```
Akses dokumentasi di browser pada: `http://localhost:8000/api/documentation`.

---

### B. Di Next.js / TypeScript (Menggunakan `swagger-ui-react`)

```bash
npm install swagger-ui-react
npm install -D @types/swagger-ui-react
```

Komponen View Swagger UI (`app/api-docs/page.tsx`):
```tsx
"use client";

import SwaggerUI from "swagger-ui-react";
import "swagger-ui-react/swagger-ui.css";

export default function ApiDocsPage() {
  return (
    <div className="bg-white min-h-screen">
      <SwaggerUI url="/api/openapi.json" />
    </div>
  );
}
```

---

## 4. Best Practices Dokumentasi Swagger & OpenAPI

1. **Jadikan Dokumentasi Bagian dari Siklus CI/CD**: Validasi berkas OpenAPI menggunakan linter seperti Spectral (`npx @stoplight/spectral-cli lint openapi.yaml`) sebelum PR di-merge.
2. **Gunakan Contoh Realistis (`example`)**: Sertakan data contoh yang jelas untuk setiap properti request dan respon agar developer frontend dapat membuat mock API dengan mudah.
3. **Dokumentasikan Respon Kesalahan (Error Responses)**: Jangan hanya mendokumentasikan status `200 OK`; cantumkan juga skema error untuk status `400 Bad Request`, `401 Unauthorized`, `403 Forbidden`, dan `422 Unprocessable Entity`.
