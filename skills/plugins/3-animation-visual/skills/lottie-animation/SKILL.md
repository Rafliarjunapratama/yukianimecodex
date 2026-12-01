---
name: lottie-animation
description: >-
  Embed, control, and optimize vector JSON Lottie animations and dotLottie files
  in React, Next.js, and web apps with playback triggers and performance controls.
---

# Lottie JSON Animation Specialist (`lottie-animation`)

Skill ini digunakan untuk mengintegrasikan animasi vektor berbasis format **JSON Lottie** dan **dotLottie** (dari LottieFiles / After Effects Bodymovin), mengatur kontrol pemutaran (*play, pause, speed, loop, frame segments*), pemicu interaktif (*hover, scroll, click*), serta teknik lazy-loading agar tidak membebani kecepatan muat halaman.

---

## 1. Keunggulan Format Lottie

- **Ukuran File Sangat Ringan**: Berbasis representasi JSON matematika vektor, 600% lebih kecil dibanding GIF atau MP4.
- **Resolusi Tanpa Batas (Sharp at Any DPI)**: Tidak pernah pecah atau buram di layar retina beresolusi tinggi.
- **Dukungan dotLottie (`.lottie`)**: Format kompresi terbaru dengan pengurangan ukuran hingga 80% tambahan.
- **Interaktivitas Penuh**: Kecepatan, arah putar, dan durasi dapat dikendalikan langsung melalui kode JavaScript.

---

## 2. Instalasi & Setup

Pustaka resmi yang direkomendasikan untuk React / Next.js:

```bash
# Menggunakan DotLottie React (Generasi terbaru, performa tinggi)
npm install @lottiefiles/dotlottie-react

# Atau pustaka Lottie React standar
npm install lottie-react
```

---

## 3. Pola Implementasi (Production Recipes)

### Resep 1: DotLottie Modern dengan Mode Interaktif (Play on Hover)
Animasi yang hanya berputar saat kursor diarahkan ke elemen:

```tsx
"use client";

import { DotLottieReact } from "@lottiefiles/dotlottie-react";
import { useState } from "react";

export function SuccessCheckmark() {
  const [dotLottie, setDotLottie] = useState<any>(null);

  return (
    <div
      className="w-24 h-24 cursor-pointer"
      onMouseEnter={() => dotLottie?.play()}
      onMouseLeave={() => dotLottie?.stop()}
    >
      <DotLottieReact
        src="https://lottie.host/xxxx-sample-animation.lottie"
        loop={false}
        autoplay={false}
        dotLottieRefCallback={(ref) => setDotLottie(ref)}
      />
    </div>
  );
}
```

---

### Resep 2: Lottie React dengan Kontrol State Sukses / Gagal
Komponen notifikasi transaksi dengan pemutaran otomatis sekali putar:

```tsx
"use client";

import Lottie from "lottie-react";
import successAnimationData from "@/assets/lottie/success-transaction.json";

export function TransactionSuccessModal({ onComplete }: { onComplete?: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center p-6 bg-neutral-900 rounded-2xl border border-neutral-800 text-center">
      <div className="w-32 h-32">
        <Lottie
          animationData={successAnimationData}
          loop={false}
          onComplete={onComplete}
          style={{ width: "100%", height: "100%" }}
        />
      </div>
      <h3 className="text-xl font-bold text-white mt-4">Pembayaran Berhasil!</h3>
      <p className="text-neutral-400 text-sm mt-1">
        Bukti transaksi telah dikirimkan ke email Anda.
      </p>
    </div>
  );
}
```

---

### Resep 3: Scroll-Linked Lottie (Animasi Sinkron dengan Scroll Halaman)
Memutar frame animasi sesuai persentase scroll pengguna:

```tsx
"use client";

import { useRef, useEffect } from "react";
import lottie, { AnimationItem } from "lottie-web";

export function ScrollLottieSection({ animationPath }: { animationPath: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const animRef = useRef<AnimationItem | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    animRef.current = lottie.loadAnimation({
      container: containerRef.current,
      renderer: "svg",
      loop: false,
      autoplay: false,
      path: animationPath,
    });

    const handleScroll = () => {
      if (!animRef.current || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const windowHeight = window.innerHeight;
      
      // Hitung posisi scroll elemen terhadap layar (0.0 sampai 1.0)
      const progress = Math.min(Math.max((windowHeight - rect.top) / (windowHeight + rect.height), 0), 1);
      const totalFrames = animRef.current.totalFrames;
      animRef.current.goToAndStop(progress * totalFrames, true);
    };

    window.addEventListener("scroll", handleScroll, { passive: true });

    return () => {
      window.removeEventListener("scroll", handleScroll);
      animRef.current?.destroy();
    };
  }, [animationPath]);

  return <div ref={containerRef} className="w-full h-96 max-w-lg mx-auto" />;
}
```

---

## 4. Best Practices & Penghematan Resource

1. **Gunakan Format `.lottie` ketimbang Raw `.json`**: Format dotLottie mengompresi payload hingga 80% lebih kecil dan mempercepat waktu inisialisasi canvas.
2. **Hentikan Pemutaran di Luar Viewport**: Jangan biarkan loop animasi terus berjalan saat elemen berada di luar layar pengguna (*offscreen*); gunakan IntersectionObserver untuk melakukan `pause()` dan `play()`.
3. **Renderer Pilihan**:
   - Gunakan renderer `svg` untuk ketajaman vektor ikon dan tombol.
   - Gunakan renderer `canvas` jika animasi memiliki ratusan layer atau partikel kompleks untuk menghemat konsumsi memori DOM.
