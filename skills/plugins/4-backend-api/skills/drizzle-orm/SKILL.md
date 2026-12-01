---
name: drizzle-orm
description: >-
  Build ultra-fast, lightweight, and type-safe database layers using Drizzle ORM,
  schema declarations (PostgreSQL/MySQL/SQLite), drizzle-kit migrations, and relational queries.
---

# Drizzle ORM Specialist (`drizzle-orm`)

Skill ini digunakan untuk merancang lapisan akses data berkecepatan tinggi (*zero-overhead, serverless-ready*) menggunakan **Drizzle ORM** dan **drizzle-kit**, mendefinisikan skema tabel murni berbasis TypeScript, menjalankan kueri ala SQL yang intuitif (*SQL-like syntax*), serta mengelola migrasi skema otomatis.

---

## 1. Keunggulan Drizzle ORM Dibanding ORM Tradisional

- **Zero Overhead & Ringan**: Ukuran bundle mendekati nol, tidak memerlukan proses generating binary runtime berat.
- **Dekat dengan Sintaks SQL (If you know SQL, you know Drizzle)**: Menghasilkan kueri SQL yang efisien tanpa kejutan query tersembunyi.
- **Dukungan Edge & Serverless Murni**: Kompatibel 100% dengan Cloudflare Workers, Vercel Edge Functions, Bun, dan Node.js.
- **Relational Query API**: Mendukung pemanggilan data relasional mirip ORM tingkat tinggi (`db.query.users.findMany({ with: { posts: true } })`).

---

## 2. Instalasi & Setup

```bash
# Untuk PostgreSQL (contoh menggunakan driver postgres.js)
npm install drizzle-orm postgres
npm install -D drizzle-kit tsx dotenv
```

### Konfigurasi Drizzle Kit (`drizzle.config.ts`):
```typescript
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL!,
  },
});
```

---

## 3. Pola Implementasi (Production Recipes)

### Resep 1: Definisi Skema Tabel & Relasi (`src/db/schema.ts`)
```typescript
import { pgTable, uuid, varchar, text, timestamp, decimal, pgEnum } from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

// 1. Enum
export const orderStatusEnum = pgEnum("order_status", ["PENDING", "PAID", "CANCELLED"]);

// 2. Tabel Users
export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// 3. Tabel Orders
export const orders = pgTable("orders", {
  id: uuid("id").defaultRandom().primaryKey(),
  orderNumber: varchar("order_number", { length: 50 }).notNull().unique(),
  totalAmount: decimal("total_amount", { precision: 12, scale: 2 }).notNull(),
  status: orderStatusEnum("status").default("PENDING").notNull(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// 4. Definisi Relasi
export const usersRelations = relations(users, ({ many }) => ({
  orders: many(orders),
}));

export const ordersRelations = relations(orders, ({ one }) => ({
  user: one(users, {
    fields: [orders.userId],
    references: [users.id],
  }),
}));
```

---

### Resep 2: Inisialisasi Database Connection (`src/db/index.ts`)
```typescript
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const connectionString = process.env.DATABASE_URL!;

// Konfigurasi connection pooling untuk serverless/Node
const client = postgres(connectionString, { max: 10 });
export const db = drizzle(client, { schema });
```

---

### Resep 3: Kueri SQL-like vs Relational Query

#### Cara 1: Menggunakan Relational Query API (Eager Loading Elegan)
```typescript
import { db } from "@/db";

export async function getUserWithOrders(userId: string) {
  return await db.query.users.findFirst({
    where: (users, { eq }) => eq(users.id, userId),
    with: {
      orders: {
        orderBy: (orders, { desc }) => [desc(orders.createdAt)],
      },
    },
  });
}
```

#### Cara 2: Menggunakan Fluent SQL-like Query Builder
```typescript
import { db } from "@/db";
import { users, orders } from "@/db/schema";
import { eq, desc } from "drizzle-orm";

export async function getTopCustomers() {
  return await db
    .select({
      userName: users.name,
      userEmail: users.email,
      orderId: orders.id,
      amount: orders.totalAmount,
    })
    .from(users)
    .innerJoin(orders, eq(users.id, orders.userId))
    .where(eq(orders.status, "PAID"))
    .orderBy(desc(orders.totalAmount))
    .limit(10);
}
```

---

## 4. Alur Kerja Migrasi (Drizzle Kit CLI)

```bash
# 1. Generate berkas migrasi SQL otomatis berdasarkan perubahan schema.ts
npx drizzle-kit generate

# 2. Terapkan migrasi ke database server
npx drizzle-kit migrate

# 3. Atau push langsung saat prototyping (tanpa berkas migration terpisah)
npx drizzle-kit push
```

---

## 5. Best Practices Drizzle ORM

1. **Gunakan `findFirst()` atau `limit(1)` Saat Mencari Entitas Unik**: Menjamin eksekusi kueri langsung berhenti begitu data ditemukan.
2. **Prepared Statements**: Untuk kueri yang dieksekusi ribuan kali per detik, gunakan `.prepare()` untuk memangkas waktu kompilasi kueri di level database engine.
3. **Penyimpanan Skema Terpusat**: Ekspor seluruh tabel dan relasi dari satu berkas `schema.ts` agar integrasi Relational Queries membaca seluruh metadata dengan benar.
