---
name: lucide-icons
description: >-
  Integrate and optimize Lucide Icons in modern web applications (React, Next.js,
  Vue, and Laravel Blade) with proper sizing, tree-shaking, and accessibility.
---

# Lucide Icons Specialist (`lucide-icons`)

Skill ini digunakan untuk mengintegrasikan kumpulan ikon vektor **Lucide Icons** (standar industri open-source pengganti Feather Icons), memastikan teknik impor yang tepat (*tree-shaking*), skalabilitas SVG, harmonisasi ketebalan garis (*stroke width*), dan standar aksesibilitas ikon pada React, Next.js, Vue, dan Laravel Blade.

---

## 1. Karakteristik & Keunggulan Lucide

- **Koleksi Lengkap & Konsisten**: 1400+ ikon dengan grid visual 24x24 px yang seragam.
- **Tree-Shaking Ramah**: Hanya ikon yang diimpor yang masuk ke dalam bundle JavaScript final.
- **Kustomisasi Luas**: Mendukung properti `size`, `color`, `strokeWidth`, dan kelas Tailwind CSS secara alami.
- **Dukungan Multi-Framework**: Tersedia untuk React (`lucide-react`), Vue (`lucide-vue-next`), Svelte, Vanilla JS, dan Laravel Blade (`mallardduck/blade-lucide-icons`).

---

## 2. Instalasi & Setup

### A. Untuk React / Next.js
```bash
npm install lucide-react
```

### B. Untuk Laravel Blade
```bash
composer require mallardduck/blade-lucide-icons
```

---

## 3. Pola Implementasi (Production Recipes)

### Resep 1: Standar Penggunaan di React & Next.js
```tsx
import { ArrowRight, CheckCircle, AlertTriangle, ShieldCheck } from "lucide-react";

export function StatusBadge({ status }: { status: "success" | "warning" | "verified" }) {
  return (
    <div className="flex items-center space-x-2">
      {status === "success" && (
        <CheckCircle className="w-5 h-5 text-emerald-500" strokeWidth={2} />
      )}
      {status === "warning" && (
        <AlertTriangle className="w-5 h-5 text-amber-500" strokeWidth={2} />
      )}
      {status === "verified" && (
        <ShieldCheck className="w-5 h-5 text-blue-500" strokeWidth={2.5} />
      )}
      <span className="text-sm font-medium">Status Akun</span>
    </div>
  );
}
```

---

### Resep 2: Dynamic Icon Loader (Render Ikon Berdasarkan String Database)
Ketika nama ikon disimpan sebagai string di CMS atau database:

```tsx
import dynamic from "next/dynamic";
import { LucideProps } from "lucide-react";
import dynamicIconImports from "lucide-react/dynamicIconImports";

interface DynamicIconProps extends LucideProps {
  name: keyof typeof dynamicIconImports;
}

export function DynamicIcon({ name, ...props }: DynamicIconProps) {
  const LucideIcon = dynamic(dynamicIconImports[name], {
    loading: () => <div className="w-6 h-6 animate-pulse bg-neutral-800 rounded" />,
  });

  return <LucideIcon {...props} />;
}

// Cara Penggunaan:
// <DynamicIcon name="credit-card" size={24} className="text-indigo-400" />
```

---

### Resep 3: Penggunaan di Laravel Blade Views
```blade
{{-- Ukuran dan kelas Tailwind langsung pada tag direktif Blade --}}
<button class="flex items-center gap-2 bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700">
    <x-lucide-download class="w-4 h-4 text-white" stroke-width="2.5" />
    <span>Unduh Laporan</span>
</button>

{{-- Ikon navigasi --}}
<a href="/settings" class="text-gray-600 hover:text-gray-900 flex items-center gap-1">
    <x-lucide-settings class="w-5 h-5" />
    <span>Pengaturan</span>
</a>
```

---

## 4. Standar Aksesibilitas Ikon (A11y)

1. **Ikon Dekoratif (Mendampingi Teks)**:
   - Sembunyikan dari pembaca layar (*screen reader*) dengan `aria-hidden="true"`:
     ```tsx
     <button>
       <Trash2 aria-hidden="true" className="w-4 h-4 mr-2" />
       <span>Hapus Data</span>
     </button>
     ```
2. **Ikon Tunggal (Tombol Tanpa Teks Label)**:
   - Wajib menyertakan teks tersembunyi (*visually hidden*) atau atribut `aria-label`:
     ```tsx
     <button aria-label="Tutup Jendela Dialog">
       <X aria-hidden="true" className="w-5 h-5" />
     </button>
     ```

---

## 5. Checklist Kualitas Penggunaan Ikon

- [ ] Ikon diimpor secara spesifik dengan nama komponen (bukan `import * as Icons`).
- [ ] Ketebalan garis (*stroke width*) konsisten di seluruh desain (standar: 1.75 atau 2 px).
- [ ] Tombol ikon tunggal memiliki label `aria-label` yang jelas.
- [ ] Warna ikon diselaraskan menggunakan kelas utilitas teks Tailwind (`text-neutral-500`, `currentColor`).
