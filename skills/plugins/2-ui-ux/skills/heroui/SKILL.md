---
name: heroui
description: >-
  Build accessible, highly customizable, and beautiful modern web interfaces
  using HeroUI (formerly NextUI v3), Tailwind CSS, React Aria, and themes.
---

# HeroUI Component Specialist (`heroui`)

Skill ini digunakan untuk merancang dan membangun antarmuka web modern dengan komponen siap pakai berestetika tinggi (*beautiful by default, customizable by design*) menggunakan **HeroUI** (sebelumnya dikenal sebagai NextUI v3), terintegrasi dengan Tailwind CSS, sistem theming adaptif, dan standar aksesibilitas berbasis **React Aria**.

---

## 1. Keunggulan & Arsitektur HeroUI

- **Alternatif Utama Shadcn/UI**: Menyediakan komponen UI tanpa perlu menyalin ratusan baris kode mentah, namun tetap mempertahankan fleksibilitas kustomisasi Tailwind penuh.
- **Aksesibilitas Kelas Satu**: Didukung oleh mesin React Aria (Adobe) untuk keyboard navigation, screen reader, dan ARIA role yang sempurna.
- **Sistem Varian Fleksibel**: Komponen mendukung varian warna (`primary`, `secondary`, `success`, `warning`, `danger`), ukuran (`sm`, `md`, `lg`), dan gaya (`solid`, `bordered`, `flat`, `faded`, `shadow`, `ghost`).
- **Dark Mode Bawaan**: Peralihan tema terang dan gelap yang mulus dan terintegrasi otomatis dengan CSS variables.

---

## 2. Instalasi & Konfigurasi Dasar

### Langkah 1: Instalasi Paket
```bash
npm install @heroui/react framer-motion
```

### Langkah 2: Konfigurasi Tailwind (`tailwind.config.js`)
Daftarkan plugin HeroUI dan path source agar kelas Tailwind dikompilasi dengan benar:

```javascript
// tailwind.config.js
const { heroui } = require("@heroui/react");

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./node_modules/@heroui/theme/dist/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {},
  },
  darkMode: "class",
  plugins: [heroui()],
};
```

### Langkah 3: Setup Provider (`app/providers.tsx`)
```tsx
"use client";

import { HeroUIProvider } from "@heroui/react";
import { ThemeProvider as NextThemesProvider } from "next-themes";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <HeroUIProvider>
      <NextThemesProvider attribute="class" defaultTheme="dark">
        {children}
      </NextThemesProvider>
    </HeroUIProvider>
  );
}
```

---

## 3. Implementasi Komponen Utama (Production Recipes)

### Resep 1: Navbar Responsif dengan User Menu & Dark Mode
```tsx
"use client";

import {
  Navbar,
  NavbarBrand,
  NavbarContent,
  NavbarItem,
  NavbarMenuToggle,
  NavbarMenu,
  NavbarMenuItem,
  Link,
  Button,
  Dropdown,
  DropdownTrigger,
  DropdownMenu,
  DropdownItem,
  Avatar,
} from "@heroui/react";
import { useState } from "react";

export function AppNavbar() {
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  return (
    <Navbar onMenuOpenChange={setIsMenuOpen} isBordered maxWidth="xl">
      <NavbarContent>
        <NavbarMenuToggle
          aria-label={isMenuOpen ? "Tutup menu" : "Buka menu"}
          className="sm:hidden"
        />
        <NavbarBrand>
          <p className="font-bold text-inherit text-xl tracking-wider">PORTAL</p>
        </NavbarBrand>
      </NavbarContent>

      <NavbarContent className="hidden sm:flex gap-6" justify="center">
        <NavbarItem isActive>
          <Link href="/dashboard" aria-current="page">Dashboard</Link>
        </NavbarItem>
        <NavbarItem>
          <Link href="/analytics" color="foreground">Analytics</Link>
        </NavbarItem>
        <NavbarItem>
          <Link href="/settings" color="foreground">Settings</Link>
        </NavbarItem>
      </NavbarContent>

      <NavbarContent justify="end">
        <Dropdown placement="bottom-end">
          <DropdownTrigger>
            <Avatar
              isBordered
              as="button"
              className="transition-transform"
              color="primary"
              name="Alex Doe"
              size="sm"
              src="https://i.pravatar.cc/150?u=a042581f4e29026704d"
            />
          </DropdownTrigger>
          <DropdownMenu aria-label="Profile Actions" variant="flat">
            <DropdownItem key="profile" className="h-14 gap-2">
              <p className="font-semibold">Signed in as</p>
              <p className="font-semibold">alex@example.com</p>
            </DropdownItem>
            <DropdownItem key="settings">Pengaturan Akun</DropdownItem>
            <DropdownItem key="logout" color="danger">Keluar</DropdownItem>
          </DropdownMenu>
        </Dropdown>
      </NavbarContent>
    </Navbar>
  );
}
```

---

### Resep 2: Data Table Interaktif dengan Pagination & Chip Status
```tsx
import {
  Table,
  TableHeader,
  TableColumn,
  TableBody,
  TableRow,
  TableCell,
  User,
  Chip,
  Tooltip,
} from "@heroui/react";

const statusColorMap: Record<string, "success" | "danger" | "warning"> = {
  active: "success",
  suspended: "danger",
  paused: "warning",
};

export function UserTable({ users }: { users: any[] }) {
  return (
    <Table aria-label="Tabel Pengguna dengan Status">
      <TableHeader>
        <TableColumn>PENGGUNA</TableColumn>
        <TableColumn>ROLE</TableColumn>
        <TableColumn>STATUS</TableColumn>
        <TableColumn align="center">AKSI</TableColumn>
      </TableHeader>
      <TableBody items={users}>
        {(item) => (
          <TableRow key={item.id}>
            <TableCell>
              <User avatarProps={{ src: item.avatar }} description={item.email} name={item.name} />
            </TableCell>
            <TableCell>{item.role}</TableCell>
            <TableCell>
              <Chip color={statusColorMap[item.status]} size="sm" variant="flat">
                {item.status.toUpperCase()}
              </Chip>
            </TableCell>
            <TableCell>
              <span className="text-lg text-default-400 cursor-pointer active:opacity-50">
                Detail
              </span>
            </TableCell>
          </TableRow>
        )}
      </TableBody>
    </Table>
  );
}
```

---

## 4. Best Practices Penggunaan HeroUI

1. **Gunakan Individual Component Imports**: Untuk proyek besar, impor komponen secara spesifik guna memangkas ukuran build JS.
2. **Kustomisasi Tema Terpusat**: Tentukan palet warna merek (`primary`, `focus`) di `tailwind.config.js` di dalam konfigurasi objek `heroui({ themes: { ... } })`.
3. **Patuhi Label Aksesibilitas**: Pastikan tombol ikon dan elemen interaktif selalu menyertakan atribut `aria-label`.
