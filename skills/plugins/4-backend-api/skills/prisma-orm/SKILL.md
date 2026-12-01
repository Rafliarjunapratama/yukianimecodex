---
name: prisma-orm
description: >-
  Model databases, manage migrations, and execute type-safe database queries
  using Prisma ORM, Prisma Client, relations, transactions, and Prisma Studio.
---

# Prisma ORM Specialist (`prisma-orm`)

Skill ini digunakan untuk merancang skema basis data deklaratif, mengelola migrasi skema (*Prisma Migrate*), menjalankan kueri data berkeamanan tipe mutlak (*Type-Safe Queries*), serta mengoptimalkan transaksi dan relasi antar tabel menggunakan **Prisma ORM** pada lingkungan Node.js, TypeScript, dan Next.js.

---

## 1. Arsitektur Inti Prisma

- **`schema.prisma`**: Satu berkas terpusat yang mendefinisikan koneksi basis data (PostgreSQL, MySQL, SQLite, MongoDB), generator client, dan model data.
- **Prisma Migrate (`npx prisma migrate dev`)**: Melacak perubahan skema ke dalam berkas migrasi SQL deklaratif dan dapat di-reproduksi.
- **Prisma Client**: Library kueri yang di-generate otomatis sesuai skema, memberikan autocomplete dan validasi tipe TypeScript saat waktu penulisan kode (*compile-time*).
- **Prisma Studio (`npx prisma studio`)**: Antarmuka visual berbasis web untuk memeriksa dan mengubah data tabel secara lokal.

---

## 2. Instalasi & Setup

```bash
# Instalasi dependensi
npm install @prisma/client
npm install -D prisma

# Inisialisasi konfigurasi prisma
npx prisma init
```

---

## 3. Pola Implementasi (Production Recipes)

### Resep 1: Definisi Skema Relasional Lengkap (`prisma/schema.prisma`)
Mendefinisikan relasi One-to-Many, Many-to-Many, Index, dan Enums:

```prisma
datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

generator client {
  provider = "prisma-client-js"
}

enum Role {
  USER
  ADMIN
  SUPERADMIN
}

enum OrderStatus {
  PENDING
  PAID
  CANCELLED
}

model User {
  id        String   @id @default(uuid())
  email     String   @unique
  name      String?
  role      Role     @default(USER)
  orders    Order[]
  profile   Profile?
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  @@index([email])
}

model Profile {
  id     String @id @default(uuid())
  bio    String?
  userId String @unique
  user   User   @relation(fields: [userId], references: [id], onDelete: Cascade)
}

model Order {
  id          String      @id @default(uuid())
  orderNumber String      @unique
  totalAmount Decimal     @db.Decimal(12, 2)
  status      OrderStatus @default(PENDING)
  userId      String
  user        User        @relation(fields: [userId], references: [id])
  createdAt   DateTime    @default(now())

  @@index([userId, status])
}
```

---

### Resep 2: Singleton Prisma Client Instance (Next.js / Node.js)
Mencegah pembuatan instance koneksi baru saat Next.js melakukan Fast Refresh (Hot Reloading):

```typescript
// lib/prisma.ts
import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["query", "error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
```

---

### Resep 3: Kueri Bersarang & Transaksi Atomik (Interactive Transactions)
Membuat user beserta profil atau memproses checkout secara atomik:

```typescript
import { prisma } from "@/lib/prisma";

export async function createOrderWithTransaction(
  userId: string,
  totalAmount: number,
  orderNumber: string
) {
  // Jalankan kueri di dalam transaksi atomik
  return await prisma.$transaction(async (tx) => {
    // 1. Verifikasi user aktif
    const user = await tx.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new Error("Pengguna tidak ditemukan");
    }

    // 2. Buat order baru
    const order = await tx.order.create({
      data: {
        userId: user.id,
        totalAmount,
        orderNumber,
        status: "PENDING",
      },
      include: {
        user: {
          select: { id: true, name: true, email: true },
        },
      },
    });

    return order;
  });
}
```

---

## 4. Best Practices Penggunaan Prisma

1. **Gunakan Properti `select` untuk Membatasi Kolom**: Jangan melakukan `findMany()` tanpa `select` jika tabel memiliki kolom teks besar atau hash password.
2. **Koneksi Pooling di Serverless (Supabase / Neon / AWS Lambda)**: Gunakan Prisma Accelerate atau PgBouncer (*connection pooling string*) untuk menghindari batas koneksi database terlampaui saat traffic melonjak.
3. **Index Kolom Pencarian**: Selalu tambahkan `@@index([foreignKey])` pada relasi tabel untuk menjamin kecepatan kueri `JOIN`.
