---
name: react-bits
description: >-
  Implement lightweight, creative React animation components, interactive text effects,
  animated backgrounds, and visual widgets inspired by React Bits.
---

# React Bits Specialist (`react-bits`)

Skill ini digunakan untuk mengintegrasikan kumpulan komponen animasi React yang ringan, mandiri (*zero-bloat*), dan sangat interaktif berbasis koleksi **React Bits** (karya Davidhdev), mencakup efek tipografi dinamis, efek teks acak (*scramble text*), latar belakang partikel gelombang, dan widget interaktif.

---

## 1. Modul Unggulan React Bits

| Kategori | Efek / Komponen | Kegunaan |
| :--- | :--- | :--- |
| **Text Animations** | `DecryptedText`, `SplitText`, `BlurText`, `ShinyText` | Efek teks futuristik seperti terminal/hacker, judul hero interaktif |
| **Backgrounds** | `Waves`, `Hyperspeed`, `GridDistortion`, `Aurora` | Latar belakang dinamis WebGL / Canvas halus |
| **Interactive Widgets** | `MagnetLines`, `ElasticSlider`, `SplashCursor` | Tombol bermagnet, kursor cairan, elemen interaksi mikro |
| **Components** | `TiltedCard`, `PixelCard`, `InfiniteScroll` | Kartu estetis dengan pixelated hover effect |

---

## 2. Karakteristik & Filosofi Desain

- **Copy-Paste Philosophy**: Komponen dapat langsung disalin ke folder komponen proyek tanpa dependensi vendor yang berat.
- **Micro-Interactions**: Fokus pada sensasi sentuhan dan respon terhadap kursor pengguna.
- **Framework Agnostic**: Berjalan mulus di Next.js (App Router), Vite React, Remix, maupun Astro.

---

## 3. Implementasi Komponen Pilihan (Production Recipes)

### Resep 1: Decrypted Text (Efek Dekripsi Teks Hacker / Matrix)
Menampilkan animasi huruf acak yang bertransformasi perlahan menjadi kata tujuan:

```tsx
"use client";

import { useEffect, useState, useRef } from "react";

interface DecryptedTextProps {
  text: string;
  speed?: number;
  maxIterations?: number;
  sequential?: boolean;
  revealDirection?: "start" | "end" | "center";
  className?: string;
  characters?: string;
}

export function DecryptedText({
  text,
  speed = 50,
  maxIterations = 10,
  sequential = true,
  className = "",
  characters = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*()",
}: DecryptedTextProps) {
  const [displayText, setDisplayText] = useState(text);
  const [isHovered, setIsHovered] = useState(false);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    let iteration = 0;
    if (intervalRef.current) clearInterval(intervalRef.current);

    intervalRef.current = setInterval(() => {
      setDisplayText(() =>
        text
          .split("")
          .map((char, index) => {
            if (char === " ") return " ";
            if (sequential && index < iteration / 2) return text[index];
            return characters[Math.floor(Math.random() * characters.length)];
          })
          .join("")
      );

      if (iteration >= maxIterations * 2) {
        setDisplayText(text);
        if (intervalRef.current) clearInterval(intervalRef.current);
      }
      iteration++;
    }, speed);

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [text, speed, maxIterations, sequential, characters, isHovered]);

  return (
    <span
      className={`font-mono inline-block ${className}`}
      onMouseEnter={() => setIsHovered((prev) => !prev)}
    >
      {displayText}
    </span>
  );
}
```

---

### Resep 2: Shiny Text (Teks Kilau Emas / Perak Metallic)
Efek gradient berkilau yang bergerak secara terus-menerus melintasi teks:

```tsx
interface ShinyTextProps {
  text: string;
  disabled?: boolean;
  speed?: number;
  className?: string;
}

export function ShinyText({
  text,
  disabled = false,
  speed = 5,
  className = "",
}: ShinyTextProps) {
  const animationDuration = `${speed}s`;

  return (
    <span
      className={`inline-block bg-clip-text text-transparent bg-gradient-to-r from-neutral-400 via-white to-neutral-400 bg-[length:200%_100%] ${
        !disabled ? "animate-shine" : ""
      } ${className}`}
      style={{
        animationDuration: animationDuration,
      }}
    >
      {text}
    </span>
  );
}
```

Tambahkan utilitas animasi di CSS / Tailwind:
```css
@keyframes shine {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}

.animate-shine {
  animation: shine var(--duration, 4s) linear infinite;
}
```

---

### Resep 3: Magnetic Button (Tombol yang Mengikuti Kursor)
Elemen tombol yang tertarik secara elastis ke arah posisi kursor mouse:

```tsx
"use client";

import { useRef, useState } from "react";
import { motion } from "framer-motion";

interface MagneticProps {
  children: React.ReactNode;
  strength?: number;
  className?: string;
}

export function Magnetic({ children, strength = 0.3, className = "" }: MagneticProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ x: 0, y: 0 });

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!ref.current) return;
    const { clientX, clientY } = e;
    const { left, top, width, height } = ref.current.getBoundingClientRect();
    const middleX = clientX - (left + width / 2);
    const middleY = clientY - (top + height / 2);
    setPosition({ x: middleX * strength, y: middleY * strength });
  };

  const handleMouseLeave = () => {
    setPosition({ x: 0, y: 0 });
  };

  return (
    <motion.div
      ref={ref}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      animate={{ x: position.x, y: position.y }}
      transition={{ type: "spring", stiffness: 150, damping: 15, mass: 0.1 }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
```

---

## 4. Best Practices Penggunaan React Bits

1. **Gunakan Efek Tipografi untuk Headline**: Animasi teks seperti `DecryptedText` atau `BlurText` sangat ideal untuk tagline hero atau angka statistik.
2. **Kinerja Rendah Overhead**: Komponen React Bits dibuat modular sehingga tidak membebani ukuran bundle produksi (*bundle size*).
3. **Pembersihan Event Listener (Cleanup)**: Pastikan event listener seperti `requestAnimationFrame`, `mousemove`, atau `setInterval` dibersihkan pada fungsi return `useEffect`.
