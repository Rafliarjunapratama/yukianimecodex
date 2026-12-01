---
name: twentyfirst-dev
description: >-
  Curate, adapt, and integrate modern community React/Tailwind UI components from 21st.dev,
  translating natural language design prompts into production-ready UI blocks.
---

# 21st.dev Community Component Integrator (`twentyfirst-dev`)

Skill ini digunakan untuk mengurasi, mengadaptasi, dan mengintegrasikan komponen UI modern buatan komunitas dari platform **21st.dev** (katalog komponen open-source siap pakai untuk AI coding agents), menerjemahkan deskripsi visual pengguna menjadi kode React + Tailwind CSS yang bersih, mandiri, dan mudah di-maintenance.

---

## 1. Filosofi & Peran 21st.dev untuk AI Agents

- **Pusat Inspirasi Komponen Generasi Baru**: Berisi ribuan variasi komponen inovatif (seperti Card glow, Navbar mengambang, pricing switcher, filter drawer, audio visualizer) yang dibuat oleh desainer engineer terkemuka.
- **Standar Ekosistem**: Mayoritas komponen dirancang agar kompatibel dengan **Tailwind CSS**, **Framer Motion**, dan arsitektur **Shadcn/UI**.
- **Kompatibilitas Copy-Paste**: Komponen tidak memerlukan npm package wrapper kaku, melainkan di-copy langsung ke direktori `components/ui/` proyek pengguna.

---

## 2. Alur Integrasi Komponen Komunitas

```
[Prompt Kebutuhan Desain dari Pengguna]
              │
              ▼
[Identifikasi Primitif: Shadcn + Tailwind + Framer Motion]
              │
              ▼
[Sintesis Komponen Mandiri (Single-File Component)]
              │
              ▼
[Harmonisasi Variabel CSS & Dark Mode Proyek]
              │
              ▼
[Verifikasi Aksesibilitas & Responsivitas Layar]
```

---

## 3. Contoh Pola Komponen Unggulan Komunitas (21st.dev Style)

### Contoh: Dynamic Floating Dock Navigation (Gaya macOS)
Menu navigasi mengambang di bawah layar dengan animasi pembesaran ikon saat kursor mendekat:

```tsx
"use client";

import { cn } from "@/lib/utils";
import {
  AnimatePresence,
  MotionValue,
  motion,
  useMotionValue,
  useSpring,
  useTransform,
} from "framer-motion";
import Link from "next/link";
import { useRef, useState } from "react";

export interface DockItem {
  title: string;
  icon: React.ReactNode;
  href: string;
}

export function FloatingDock({
  items,
  className,
}: {
  items: DockItem[];
  className?: string;
}) {
  const mouseX = useMotionValue(Infinity);

  return (
    <motion.div
      onMouseMove={(e) => mouseX.set(e.pageX)}
      onMouseLeave={() => mouseX.set(Infinity)}
      className={cn(
        "mx-auto flex h-16 gap-4 items-end rounded-2xl bg-neutral-900/80 backdrop-blur-md px-4 pb-3 border border-neutral-800",
        className
      )}
    >
      {items.map((item) => (
        <DockIcon mouseX={mouseX} key={item.title} {...item} />
      ))}
    </motion.div>
  );
}

function DockIcon({
  mouseX,
  title,
  icon,
  href,
}: DockItem & { mouseX: MotionValue }) {
  const ref = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState(false);

  const distance = useTransform(mouseX, (val) => {
    const bounds = ref.current?.getBoundingClientRect() ?? { x: 0, width: 0 };
    return val - bounds.x - bounds.width / 2;
  });

  const widthSync = useTransform(distance, [-150, 0, 150], [40, 80, 40]);
  const width = useSpring(widthSync, { mass: 0.1, stiffness: 150, damping: 12 });

  return (
    <Link href={href}>
      <motion.div
        ref={ref}
        style={{ width }}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        className="aspect-square rounded-full bg-neutral-800 flex items-center justify-center relative border border-neutral-700"
      >
        <AnimatePresence>
          {hovered && (
            <motion.div
              initial={{ opacity: 0, y: 10, x: "-50%" }}
              animate={{ opacity: 1, y: 0, x: "-50%" }}
              exit={{ opacity: 0, y: 2, x: "-50%" }}
              className="px-2 py-0.5 whitespace-pre rounded-md bg-neutral-950 text-white border border-neutral-800 text-xs absolute left-1/2 -top-8 w-fit"
            >
              {title}
            </motion.div>
          )}
        </AnimatePresence>
        <div className="w-5 h-5 flex items-center justify-center text-neutral-300">
          {icon}
        </div>
      </motion.div>
    </Link>
  );
}
```

---

## 4. Panduan Adaptasi Komponen Komunitas ke Proyek Nyata

1. **Eliminasi Dependensi Tersembunyi**: Periksa apakah komponen menggunakan font proprietary atau aset eksternal. Ganti dengan font sistem (Inter, Geist) dan ikon open-source (Lucide).
2. **Gunakan Konvensi `cn()`**: Pastikan setiap elemen root menerima properti `className` dan menggabungkannya dengan `clsx` + `twMerge`.
3. **Optimasi untuk SSR (Next.js)**: Tambahkan direktif `"use client";` jika komponen menggunakan hooks (`useState`, `useRef`, `useMotionValue`).
