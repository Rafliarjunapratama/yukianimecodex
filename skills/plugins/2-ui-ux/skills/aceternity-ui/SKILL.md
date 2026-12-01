---
name: aceternity-ui
description: >-
  Build futuristic, interactive landing pages and creative visual components
  using Aceternity UI, 3D card effects, spotlights, background beams, bento grids, and glowing borders.
---

# Aceternity UI Specialist (`aceternity-ui`)

Skill ini digunakan untuk mengimplementasikan komponen kreatif dengan visual memukau (*high-impact interactive effects*) berbasis **Aceternity UI**, mencakup kartu 3D (*perspective tilt*), sorotan lampu (*spotlight*), grid bento interaktif, berkas cahaya background (*background beams*), dan teks bersinar (*sparkles/lamp effect*).

---

## 1. Komponen Kunci Aceternity UI

| Komponen | Efek Visual | Kegunaan Terbaik |
| :--- | :--- | :--- |
| **Spotlight** | Sorotan cahaya melengkung dinamis di atas elemen gelap | Background Hero Section website AI / SaaS |
| **3D Card Effect** | Kartu melayang dengan kedalaman 3D saat kursor digerakkan | Showcase produk, pricing table, portfolio showcase |
| **Background Beams** | Garis cahaya laser bergerak halus di latar belakang | Section pendaftaran / form login eksklusif |
| **Bento Grid** | Tata letak kotak modern terstruktur dengan hover interaktif | Fitur unggulan produk (*Feature section*) |
| **Lamp Effect** | Sumber cahaya lampu futuristik di bagian atas judul | Headline utama, peluncuran produk baru |
| **Hover Border Gradient** | Border bersinar yang mengikuti orientasi pergerakan kursor | Tombol aksi utama, kartu interaktif |

---

## 2. Setup & Kebutuhan Dependensi

Aceternity UI sangat mengandalkan kombinasi **Tailwind CSS**, **Framer Motion**, dan pustaka SVG math (seperti `canvas-confetti` atau `simplex-noise` untuk efek khusus).

```bash
npm install framer-motion clsx tailwind-merge
```

### Konfigurasi Tailwind Helper (`lib/utils.ts`):
```typescript
import { ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
```

---

## 3. Implementasi Komponen Utama (Production Recipes)

### Resep 1: Spotlight (Hero Glow Ambient)
Menghasilkan sorotan cahaya dramatis di belakang teks hero:

```tsx
import React from "react";
import { cn } from "@/lib/utils";

type SpotlightProps = {
  className?: string;
  fill?: string;
};

export const Spotlight = ({ className, fill = "white" }: SpotlightProps) => {
  return (
    <svg
      className={cn(
        "animate-spotlight pointer-events-none absolute z-[1] h-[169%] w-[138%] lg:w-[84%] opacity-0",
        className
      )}
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 3787 2842"
      fill="none"
    >
      <g filter="url(#filter)">
        <ellipse
          cx="1924.71"
          cy="273.501"
          rx="1924.71"
          ry="273.501"
          transform="matrix(-0.822377 -0.568943 -0.568943 0.822377 3631.88 2291.09)"
          fill={fill}
          fillOpacity="0.21"
        ></ellipse>
      </g>
      <defs>
        <filter
          id="filter"
          x="0.860352"
          y="0.838989"
          width="3785.16"
          height="2840.26"
          filterUnits="userSpaceOnUse"
          colorInterpolationFilters="sRGB"
        >
          <feFlood floodOpacity="0" result="BackgroundImageFix"></feFlood>
          <feBlend
            mode="normal"
            in="SourceGraphic"
            in2="BackgroundImageFix"
            result="shape"
          ></feBlend>
          <feGaussianBlur
            stdDeviation="151"
            result="effect1_foregroundBlur_1065_8"
          ></feGaussianBlur>
        </filter>
      </defs>
    </svg>
  );
};
```

Tailwind keyframe untuk Spotlight:
```javascript
// tailwind.config.js
module.exports = {
  theme: {
    extend: {
      animation: {
        spotlight: "spotlight 2s ease .75s 1 forwards",
      },
      keyframes: {
        spotlight: {
          "0%": { opacity: 0, transform: "translate(-72%, -62%) scale(0.5)" },
          "100%": { opacity: 1, transform: "translate(-50%,-40%) scale(1)" },
        },
      },
    },
  },
};
```

---

### Resep 2: 3D Perspective Card (Card Tilt Effect)
Kartu dengan efek pergeseran sumbu Z dan tilt mouse yang responsif:

```tsx
"use client";

import { cn } from "@/lib/utils";
import React, { createContext, useState, useContext, useRef } from "react";

const MouseEnterContext = createContext<
  [boolean, React.Dispatch<React.SetStateAction<boolean>>] | undefined
>(undefined);

export const CardContainer = ({
  children,
  className,
  containerClassName,
}: {
  children?: React.ReactNode;
  className?: string;
  containerClassName?: string;
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isMouseEntered, setIsMouseEntered] = useState(false);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!containerRef.current) return;
    const { left, top, width, height } =
      containerRef.current.getBoundingClientRect();
    const x = (e.clientX - left - width / 2) / 25;
    const y = (e.clientY - top - height / 2) / 25;
    containerRef.current.style.transform = `rotateY(${x}deg) rotateX(${-y}deg)`;
  };

  const handleMouseEnter = () => {
    setIsMouseEntered(true);
  };

  const handleMouseLeave = () => {
    if (!containerRef.current) return;
    setIsMouseEntered(false);
    containerRef.current.style.transform = `rotateY(0deg) rotateX(0deg)`;
  };

  return (
    <MouseEnterContext.Provider value={[isMouseEntered, setIsMouseEntered]}>
      <div
        className={cn("flex items-center justify-center py-10", containerClassName)}
        style={{ perspective: "1000px" }}
      >
        <div
          ref={containerRef}
          onMouseEnter={handleMouseEnter}
          onMouseMove={handleMouseMove}
          onMouseLeave={handleMouseLeave}
          className={cn(
            "relative transition-all duration-200 ease-linear",
            className
          )}
          style={{ transformStyle: "preserve-3d" }}
        >
          {children}
        </div>
      </div>
    </MouseEnterContext.Provider>
  );
};
```

---

### Resep 3: Bento Grid Layout
Tata letak bento serbaguna untuk memamerkan fitur produk secara dinamis:

```tsx
import { cn } from "@/lib/utils";

export const BentoGrid = ({
  className,
  children,
}: {
  className?: string;
  children?: React.ReactNode;
}) => {
  return (
    <div
      className={cn(
        "grid md:auto-rows-[18rem] grid-cols-1 md:grid-cols-3 gap-4 max-w-7xl mx-auto",
        className
      )}
    >
      {children}
    </div>
  );
};

export const BentoGridItem = ({
  className,
  title,
  description,
  header,
  icon,
}: {
  className?: string;
  title?: string | React.ReactNode;
  description?: string | React.ReactNode;
  header?: React.ReactNode;
  icon?: React.ReactNode;
}) => {
  return (
    <div
      className={cn(
        "row-span-1 rounded-xl group/bento hover:shadow-xl transition duration-200 shadow-input dark:shadow-none p-4 dark:bg-black dark:border-white/[0.2] bg-white border border-transparent justify-between flex flex-col space-y-4",
        className
      )}
    >
      {header}
      <div className="group-hover/bento:translate-x-2 transition duration-200">
        {icon}
        <div className="font-sans font-bold text-neutral-600 dark:text-neutral-200 mb-2 mt-2">
          {title}
        </div>
        <div className="font-sans font-normal text-neutral-600 text-xs dark:text-neutral-300">
          {description}
        </div>
      </div>
    </div>
  );
};
```

---

## 4. Best Practices Penggunaan Aceternity UI

1. **Dark Theme Optimization**: Komponen Aceternity terlihat paling menonjol pada tema gelap (*dark background* `#000000` atau `#09090b`).
2. **Layering & Z-Index Management**: Komponen cahaya seperti `Spotlight` dan `BackgroundBeams` harus memiliki kelas `pointer-events-none` dan z-index terkontrol agar tidak menghalangi tombol atau form input.
3. **Mobile Responsiveness**: Selalu turunkan efek 3D tilt pada layar sentuh ponsel (touch screen) untuk menjaga fluiditas scrolling.
