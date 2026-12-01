---
name: zod-validation
description: >-
  Define declarative schema validation, parse untrusted runtime inputs, infer TypeScript types,
  and handle complex data transformations using Zod.
---

# Zod Schema Validation Specialist (`zod-validation`)

Skill ini digunakan untuk mendefinisikan skema validasi data deklaratif (*declarative schema validation*), memvalidasi masukan runtime dari pengguna atau API eksternal (*runtime parsing*), menginferensi tipe statis TypeScript secara otomatis (`z.infer`), melakukan transformasi data, serta menghasilkan pesan kesalahan ramah pengguna menggunakan **Zod**.

---

## 1. Konsep Utama Zod

- **Schema as Single Source of Truth**: Satu skema mendefinisikan aturan validasi runtime sekaligus tipe data TypeScript waktu kompilasi.
- **`safeParse()` vs `parse()`**: `safeParse` mengembalikan objek status `{ success: true, data }` atau `{ success: false, error }` tanpa melempar exception fatal.
- **Type Coercion (`z.coerce`)**: Mengubah tipe string dari form HTML query params menjadi integer atau boolean secara otomatis.
- **Refinements (`.refine()`)**: Validasi aturan bisnis tingkat lanjut (seperti konfirmasi password cocok atau verifikasi tanggal lampau).

---

## 2. Instalasi & Setup

```bash
npm install zod
```

---

## 3. Pola Implementasi (Production Recipes)

### Resep 1: Skema Registrasi Kompleks dengan Custom Refinement
Memvalidasi email, kekuatan password, dan kecocokan konfirmasi password:

```typescript
import { z } from "zod";

export const RegisterSchema = z
  .object({
    name: z
      .string()
      .min(2, "Nama minimal harus 2 karakter")
      .max(50, "Nama maksimal 50 karakter")
      .trim(),
    email: z
      .string()
      .email("Format alamat email tidak valid")
      .toLowerCase()
      .trim(),
    password: z
      .string()
      .min(8, "Password minimal harus 8 karakter")
      .regex(/[A-Z]/, "Password harus memiliki setidaknya satu huruf besar")
      .regex(/[0-9]/, "Password harus memiliki setidaknya satu angka")
      .regex(/[^A-Za-z0-9]/, "Password harus memiliki setidaknya satu simbol"),
    confirmPassword: z.string(),
    termsAccepted: z.literal(true, {
      errorMap: () => ({ message: "Anda wajib menyetujui syarat dan ketentuan" }),
    }),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Konfirmasi kata sandi tidak cocok",
    path: ["confirmPassword"], // Tempatkan error di bawah field confirmPassword
  });

// Inferensi Tipe TypeScript secara Otomatis
export type RegisterInput = z.infer<typeof RegisterSchema>;
```

---

### Resep 2: Safe Parsing pada API Route Handler (Next.js App Router)
Memvalidasi payload JSON dan mengembalikan format error terstruktur:

```typescript
// app/api/auth/register/route.ts
import { NextResponse } from "next/server";
import { RegisterSchema } from "@/schemas/auth";

export async function POST(request: Request) {
  try {
    const json = await request.json();

    // 1. Validasi menggunakan safeParse
    const result = RegisterSchema.safeParse(json);

    if (!result.success) {
      // Format error menjadi mapping field => pesan
      const formattedErrors = result.error.flatten().fieldErrors;
      return NextResponse.json(
        { message: "Validasi data gagal", errors: formattedErrors },
        { status: 422 }
      );
    }

    // 2. Data terjamin aman dan bertipe kuat
    const validatedData = result.data;
    // Lanjutkan pembuatan akun di database...

    return NextResponse.json({ success: true, user: { email: validatedData.email } }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ message: "Payload JSON tidak valid" }, { status: 400 });
  }
}
```

---

### Resep 3: Transformasi Data & Type Coercion (Query String / Form-Data)
Mengubah input string dari URL search params menjadi tipe data yang sesuai:

```typescript
export const PaginationFilterSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().optional(),
  sortBy: z.enum(["created_at", "price", "popularity"]).default("created_at"),
  order: z.enum(["asc", "desc"]).default("desc"),
  tags: z
    .string()
    .optional()
    .transform((val) => (val ? val.split(",").map((t) => t.trim()) : [])),
});

export type PaginationFilter = z.infer<typeof PaginationFilterSchema>;
```

---

## 4. Best Practices Penggunaan Zod

1. **Gunakan `z.infer<typeof Schema>`**: Jangan membuat interface TypeScript secara manual yang menduplikasi skema Zod. Biarkan Zod menjadi sumber kebenaran tunggal (*single source of truth*).
2. **Kustomisasi Pesan Error di Level Skema**: Tuliskan pesan kesalahan yang jelas dan mudah dipahami pengguna langsung di dalam argumen validator (`z.string().min(5, "Pesan error")`).
3. **Penyimpanan Skema Terpusat**: Simpan skema di dalam direktori `src/schemas/` agar dapat dibagikan bersama antara validasi frontend (React Hook Form) dan backend (API endpoint).
