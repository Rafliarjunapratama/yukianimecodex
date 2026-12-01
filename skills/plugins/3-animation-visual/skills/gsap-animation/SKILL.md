---
name: gsap-animation
description: >-
  Build complex, sequenced, and scroll-driven web animations using GreenSock (GSAP),
  ScrollTrigger, Timelines, and the @gsap/react useGSAP hook.
---

# GSAP Complex Animation Specialist (`gsap-animation`)

Skill ini digunakan untuk mengimplementasikan animasi web tingkat lanjut dengan presisi tinggi menggunakan **GreenSock Animation Platform (GSAP)**, orkestrasi linimasa (*Timelines*), animasi berbasis scroll (*ScrollTrigger*), efek pin layar (*pinning*), serta integrasi aman dengan React/Next.js melalui hook `@gsap/react`.

---

## 1. Arsitektur Inti GSAP

- **Tween Basics**: `gsap.to()`, `gsap.from()`, `gsap.fromTo()` untuk memanipulasi properti CSS atau objek JS.
- **Timelines (`gsap.timeline()`)**: Mengurutkan puluhan animasi tanpa perlu menghitung jeda `delay` manual.
- **ScrollTrigger**: Mengontrol playback animasi, scrub timeline sesuai posisi scroll, dan menahan (*pin*) section saat user scroll.
- **useGSAP Hook**: Mencegah memory leaks dan memastikan pembersihan context animasi (*revert / cleanup*) saat komponen di-unmount di React.

---

## 2. Instalasi & Setup

```bash
npm install gsap @gsap/react
```

### Registrasi Plugin Global:
```typescript
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";

// Daftarkan plugin resmi
gsap.registerPlugin(ScrollTrigger, useGSAP);
```

---

## 3. Pola Implementasi (Production Recipes)

### Resep 1: Hero Section Complex Timeline Animation
Orkestrasi sekuensial yang mengatur kemunculan badge, judul teks, paragraf, dan tombol aksi:

```tsx
"use client";

import { useRef } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";

export function HeroTimeline() {
  const containerRef = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const tl = gsap.timeline({ defaults: { ease: "power3.out", duration: 0.8 } });

      tl.from(".hero-badge", { y: -20, opacity: 0 })
        .from(".hero-title span", {
          y: 40,
          opacity: 0,
          stagger: 0.15,
        }, "-=0.4")
        .from(".hero-desc", { y: 20, opacity: 0 }, "-=0.3")
        .from(".hero-cta", { scale: 0.9, opacity: 0, stagger: 0.1 }, "-=0.2");
    },
    { scope: containerRef }
  );

  return (
    <div ref={containerRef} className="py-24 text-center max-w-4xl mx-auto px-4">
      <div className="hero-badge inline-block px-3 py-1 rounded-full bg-indigo-900/50 text-indigo-400 text-xs font-semibold mb-6 border border-indigo-700/50">
        Rilis Versi 3.0
      </div>
      <h1 className="hero-title text-5xl md:text-6xl font-bold tracking-tight text-white mb-6">
        <span>Kinerja</span> <span>Tanpa</span> <span>Kompromi</span>
      </h1>
      <p className="hero-desc text-lg text-neutral-400 mb-8 max-w-2xl mx-auto">
        Kombinasi fleksibilitas arsitektur modern dan kecepatan render tingkat tinggi.
      </p>
      <div className="hero-cta flex justify-center gap-4">
        <button className="bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-3 rounded-lg font-medium transition">
          Mulai Uji Coba
        </button>
      </div>
    </div>
  );
}
```

---

### Resep 2: ScrollTrigger Pinning & Scrub Horizontal Showcase
Menahan viewport layar dan menggeser deretan kartu fitur secara horizontal saat pengguna scroll:

```tsx
"use client";

import { useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(ScrollTrigger);

export function HorizontalFeatureShowcase({ cards }: { cards: string[] }) {
  const sectionRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const track = trackRef.current;
      if (!track) return;

      const totalScrollWidth = track.scrollWidth - window.innerWidth;

      gsap.to(track, {
        x: -totalScrollWidth,
        ease: "none",
        scrollTrigger: {
          trigger: sectionRef.current,
          pin: true,
          scrub: 1, // Smooth scrubbing dengan lag 1 detik
          start: "top top",
          end: () => `+=${totalScrollWidth}`,
          invalidateOnRefresh: true,
        },
      });
    },
    { scope: sectionRef }
  );

  return (
    <section ref={sectionRef} className="h-screen overflow-hidden bg-neutral-950 flex items-center">
      <div ref={trackRef} className="flex gap-8 pl-12 pr-12 will-change-transform">
        {cards.map((title, i) => (
          <div
            key={i}
            className="w-[400px] h-[480px] shrink-0 rounded-2xl bg-neutral-900 border border-neutral-800 p-8 flex flex-col justify-between shadow-2xl"
          >
            <span className="text-4xl font-black text-indigo-500">0{i + 1}</span>
            <h3 className="text-2xl font-bold text-white">{title}</h3>
            <p className="text-neutral-400 text-sm">
              Deskripsi fitur lengkap yang mendemonstrasikan keunggulan sistem.
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
```

---

## 4. Best Practices Penggunaan GSAP

1. **Selalu Gunakan `useGSAP` dengan `{ scope: containerRef }`**: Membatasi pencarian selector class hanya di dalam kontainer terkait dan memastikan semua tween otomatis dibatalkan saat unmount.
2. **Gunakan `will-change: transform` pada Elemen Animasi Berat**: Memberitahu browser untuk membuat compositing layer terpisah di GPU.
3. **Penyelarasan Responsif (`gsap.matchMedia()`)**: Matikan animasi scroll horizontal rumit pada layar ponsel di bawah 768px agar navigasi pengguna tetap natural.
