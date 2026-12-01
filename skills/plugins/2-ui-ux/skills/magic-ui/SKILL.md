---
name: magic-ui
description: >-
  Design and build modern, high-converting landing pages and premium UI components
  using Magic UI, marquee animations, background effects, border beams, and text animations.
---

# Magic UI Specialist (`magic-ui`)

Skill ini digunakan untuk merancang dan membangun antarmuka web modern dengan standar estetika tinggi (*design engineer quality*), memanfaatkan katalog komponen **Magic UI**, animasi teks interaktif, efek border dinamis, background visual ambient, dan tata letak landing page premium.

---

## 1. Komponen Utama & Kategori Magic UI

| Kategori | Komponen Unggulan | Kasus Penggunaan Ideal |
| :--- | :--- | :--- |
| **Hero & Backgrounds** | `Particles`, `RetroGrid`, `Ripple`, `DotPattern`, `Meteors` | Background hero section, visual ambient yang futuristik |
| **Borders & Highlights** | `BorderBeam`, `ShineBorder`, `NeonGradientCard` | Kartu fitur unggulan, CTA button, card pricing |
| **Text Animations** | `WordRotate`, `TypingAnimation`, `NumberTicker`, `BlurIn` | Headline hero, testimonial stat counters, badge teks dinamis |
| **Cards & Layouts** | `Marquee`, `BentoGrid`, `AnimatedList`, `Dock` | Logo cloud partner, social proof feeds, navigation dock |
| **Buttons & Interactive** | `RainbowButton`, `ShimmerButton`, `PulsatingButton` | Call-To-Action (CTA) berkonversi tinggi |

---

## 2. Setup & Prasyarat Teknis

Magic UI dibangun di atas **Tailwind CSS** dan **Framer Motion** (Motion).

### Langkah 1: Instalasi Dependensi Inti
```bash
npm install framer-motion clsx tailwind-merge lucide-react
```

### Langkah 2: Helper Utilitas `cn` (`lib/utils.ts`)
```typescript
import { ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
```

### Langkah 3: Konfigurasi Animasi Tailwind (`tailwind.config.js`)
Pastikan plugin `tailwindcss-animate` terpasang jika menggunakan efek shimmer dan border beam:
```bash
npm install -D tailwindcss-animate
```

---

## 3. Implementasi Komponen Kunci (Production Recipes)

### Resep 1: Marquee Infinite Carousel (Logo Cloud & Review)
Komponen bergerak tak berujung untuk social proof:

```tsx
import { cn } from "@/lib/utils";

interface MarqueeProps {
  className?: string;
  reverse?: boolean;
  pauseOnHover?: boolean;
  children?: React.ReactNode;
  vertical?: boolean;
  repeat?: number;
}

export function Marquee({
  className,
  reverse,
  pauseOnHover = false,
  children,
  vertical = false,
  repeat = 4,
}: MarqueeProps) {
  return (
    <div
      className={cn(
        "group flex overflow-hidden p-2 [--duration:40s] [--gap:1rem] [gap:var(--gap)]",
        {
          "flex-row": !vertical,
          "flex-col": vertical,
        },
        className
      )}
    >
      {Array(repeat)
        .fill(0)
        .map((_, i) => (
          <div
            key={i}
            className={cn("flex shrink-0 justify-around [gap:var(--gap)]", {
              "animate-marquee flex-row": !vertical,
              "animate-marquee-vertical flex-col": vertical,
              "group-hover:[animation-play-state:paused]": pauseOnHover,
              "[animation-direction:reverse]": reverse,
            })}
          >
            {children}
          </div>
        ))}
    </div>
  );
}
```

---

### Resep 2: Border Beam (Kartu Sorotan / Pricing Card)
Memberikan efek sinar laser yang mengitari border kartu:

```tsx
import { cn } from "@/lib/utils";

interface BorderBeamProps {
  className?: string;
  size?: number;
  duration?: number;
  borderWidth?: number;
  anchor?: number;
  colorFrom?: string;
  colorTo?: string;
  delay?: number;
}

export function BorderBeam({
  className,
  size = 200,
  duration = 15,
  anchor = 90,
  borderWidth = 1.5,
  colorFrom = "#ffaa40",
  colorTo = "#9c40ff",
  delay = 0,
}: BorderBeamProps) {
  return (
    <div
      style={
        {
          "--size": size,
          "--duration": duration,
          "--anchor": anchor,
          "--border-width": borderWidth,
          "--color-from": colorFrom,
          "--color-to": colorTo,
          "--delay": `-${delay}s`,
        } as React.CSSProperties
      }
      className={cn(
        "pointer-events-none absolute inset-0 rounded-[inherit] [border:calc(var(--border-width)*1px)_solid_transparent]",
        "![mask-clip:padding-box,border-box] ![mask-composite:intersect] [mask:linear-gradient(transparent,transparent),linear-gradient(white,white)]",
        "after:absolute after:aspect-square after:w-[calc(var(--size)*1px)] after:animate-border-beam after:[animation-delay:var(--delay)] after:[background:linear-gradient(to_left,var(--color-from),var(--color-to),transparent)] after:[offset-anchor:calc(var(--anchor)*1%)_50%] after:[offset-path:rect(0_auto_auto_0_round_calc(var(--size)*1px))]",
        className
      )}
    />
  );
}
```

---

### Resep 3: Number Ticker (Animasi Angka Counter Dinamis)
Animasi transisi angka halus saat elemen masuk ke viewport:

```tsx
"use client";

import { useEffect, useRef } from "react";
import { useInView, useMotionValue, useSpring } from "framer-motion";
import { cn } from "@/lib/utils";

export function NumberTicker({
  value,
  direction = "up",
  delay = 0,
  className,
}: {
  value: number;
  direction?: "up" | "down";
  delay?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const motionValue = useMotionValue(direction === "down" ? value : 0);
  const springValue = useSpring(motionValue, {
    damping: 60,
    stiffness: 100,
  });
  const isInView = useInView(ref, { once: true, margin: "0px" });

  useEffect(() => {
    if (isInView) {
      setTimeout(() => {
        motionValue.set(direction === "down" ? 0 : value);
      }, delay * 1000);
    }
  }, [motionValue, isInView, delay, value, direction]);

  useEffect(
    () =>
      springValue.on("change", (latest) => {
        if (ref.current) {
          ref.current.textContent = Intl.NumberFormat("en-US").format(
            Math.round(latest)
          );
        }
      }),
    [springValue]
  );

  return (
    <span
      className={cn("inline-block tabular-nums tracking-wider", className)}
      ref={ref}
    />
  );
}
```

---

## 4. Best Practices Penggunaan Magic UI

1. **Prioritaskan Performa**: Gunakan efek partikel berat (`Particles`, `Ripple`) hanya pada bagian *Hero*, jangan letakkan di seluruh scroll halaman agar tidak membebani GPU perangkat seluler.
2. **Accessible Animations**: Dukung preferensi pengguna dengan menyertakan media query `prefers-reduced-motion` untuk mematikan animasi berkecepatan tinggi.
3. **Harmonisasi Warna Gelap/Terang**: Pastikan gradasi dan efek glow tetap memiliki kontras teks yang memenuhi standar WCAG AA.
