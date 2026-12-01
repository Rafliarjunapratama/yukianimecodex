---
name: motion-animation
description: >-
  Build smooth, production-ready declarative UI animations, gestures, layout transitions,
  and scroll-linked effects using Motion (Framer Motion).
---

# Motion (Framer Motion) Specialist (`motion-animation`)

Skill ini digunakan untuk mengimplementasikan animasi antarmuka pengguna profesional, interaksi gestur halus (*drag, hover, tap*), transisi tata letak (*shared layout animations*), dan animasi terikat scroll (*scroll-linked & scroll-triggered*) menggunakan pustaka **Motion** (sebelumnya Framer Motion) pada React dan Next.js.

---

## 1. Konsep Inti Motion

| Fitur | Primitif / Hook | Kasus Penggunaan Utama |
| :--- | :--- | :--- |
| **Declarative Props** | `initial`, `animate`, `exit`, `transition` | Transisi masuk dan keluar elemen halaman |
| **Animation Variants** | `variants={{ hidden: {...}, visible: {...} }}` | Pengaturan animasi terkoordinasi dan efek stagger pada list |
| **Presence Removal** | `<AnimatePresence mode="wait">` | Animasi saat komponen dihapus dari DOM (modal, toast, tab) |
| **Layout Animations** | `layout`, `layoutId` | Shared element transitions (seperti tab indicator yang meluncur) |
| **Scroll Animations** | `useScroll`, `useTransform`, `useSpring` | Progress bar scroll, parallax hero background |
| **Gestures** | `whileHover`, `whileTap`, `drag` | Interaksi tombol elastis, kartu swipeable, slider |

---

## 2. Instalasi & Setup

```bash
# Instalasi pustaka motion terbaru
npm install framer-motion
# atau paket motion independen:
npm install motion
```

---

## 3. Pola Animasi Produksi (Production Recipes)

### Resep 1: Staggered Fade-In List (Menu atau Kartu Produk)
Menampilkan daftar elemen secara berurutan (*cascading*) dengan jeda waktu yang teratur:

```tsx
"use client";

import { motion } from "framer-motion";

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.1, // Jeda 100ms antar item
      delayChildren: 0.2,
    },
  },
};

const itemVariants = {
  hidden: { opacity: 0, y: 20 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { type: "spring", stiffness: 300, damping: 24 },
  },
};

export function StaggeredList({ items }: { items: string[] }) {
  return (
    <motion.ul
      variants={containerVariants}
      initial="hidden"
      animate="visible"
      className="space-y-3"
    >
      {items.map((item, index) => (
        <motion.li
          key={index}
          variants={itemVariants}
          className="p-4 rounded-lg bg-neutral-900 border border-neutral-800 text-neutral-100"
        >
          {item}
        </motion.li>
      ))}
    </motion.ul>
  );
}
```

---

### Resep 2: Shared Layout Animated Tabs (Sliding Pill Indicator)
Indikator pill yang meluncur mulus mengikuti tombol tab yang aktif:

```tsx
"use client";

import { useState } from "react";
import { motion } from "framer-motion";

const tabs = ["Ringkasan", "Fitur", "Harga", "FAQ"];

export function SlidingTabs() {
  const [activeTab, setActiveTab] = useState(tabs[0]);

  return (
    <div className="flex space-x-2 bg-neutral-900/60 p-1 rounded-full border border-neutral-800 w-fit">
      {tabs.map((tab) => (
        <button
          key={tab}
          onClick={() => setActiveTab(tab)}
          className={`relative px-4 py-2 text-sm font-medium transition-colors duration-200 rounded-full ${
            activeTab === tab ? "text-white" : "text-neutral-400 hover:text-neutral-200"
          }`}
        >
          {activeTab === tab && (
            <motion.div
              layoutId="active-pill"
              className="absolute inset-0 bg-indigo-600 rounded-full"
              transition={{ type: "spring", stiffness: 400, damping: 30 }}
            />
          )}
          <span className="relative z-10">{tab}</span>
        </button>
      ))}
    </div>
  );
}
```

---

### Resep 3: Scroll-Linked Parallax Hero Section
Elemen visual yang bergeser dengan kecepatan berbeda mengikuti putaran roda mouse:

```tsx
"use client";

import { useRef } from "react";
import { motion, useScroll, useTransform } from "framer-motion";

export function ParallaxHero() {
  const containerRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ["start start", "end start"],
  });

  const textY = useTransform(scrollYProgress, [0, 1], ["0%", "150%"]);
  const bgOpacity = useTransform(scrollYProgress, [0, 0.8], [1, 0]);

  return (
    <div
      ref={containerRef}
      className="relative h-screen flex items-center justify-center overflow-hidden bg-neutral-950"
    >
      <motion.div
        style={{ opacity: bgOpacity }}
        className="absolute inset-0 bg-[radial-gradient(circle_at_center,_var(--tw-gradient-stops))] from-indigo-900/40 via-neutral-950 to-neutral-950"
      />
      <motion.div style={{ y: textY }} className="relative z-10 text-center px-4">
        <h1 className="text-6xl font-extrabold text-white tracking-tight sm:text-7xl">
          Pengalaman Animasi Kelas Dunia
        </h1>
        <p className="mt-4 text-xl text-neutral-400 max-w-2xl mx-auto">
          Ditenagai oleh fisika spring Motion untuk respon antarmuka yang alami.
        </p>
      </motion.div>
    </div>
  );
}
```

---

## 4. Best Practices & Kinerja Animasi

1. **Gunakan Transform dan Opacity Saja**: Batasi animasi pada properti `transform` (`x`, `y`, `scale`, `rotate`) dan `opacity` untuk menjamin render berjalan di GPU thread (*hardware accelerated* tanpa layout reflow).
2. **Hindari Animasi `width` dan `height` Langsung**: Gunakan `layout` prop atau `scale` ketimbang menganimasikan dimensi CSS langsung.
3. **Patuhi `prefers-reduced-motion`**: Gunakan hook `useReducedMotion()` dari Motion untuk menyediakan fallback statis bagi pengguna dengan sensitivitas vestibular.
