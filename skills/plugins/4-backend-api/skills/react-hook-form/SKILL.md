---
name: react-hook-form
description: >-
  Build high-performance, accessible web forms using React Hook Form, Controller,
  zodResolver validation, dynamic field arrays, and isolated re-renders.
---

# React Hook Form Specialist (`react-hook-form`)

Skill ini digunakan untuk merancang dan membangun formulir web berkinerja tinggi (*high-performance web forms*), mengelola status form tanpa re-render yang tidak perlu (*uncontrolled components approach*), mengintegrasikan validasi schema **Zod** melalui `@hookform/resolvers`, menangani form bertingkat (*dynamic field arrays*), serta menghubungkan komponen UI kustom menggunakan `<Controller />`.

---

## 1. Keunggulan Arsitektur React Hook Form

- **Isolasi Re-render**: Mengetik pada satu input field tidak memicu render ulang pada seluruh form, menjaga performa tetap 60 FPS pada form dengan ratusan input.
- **Ukuran Sangat Kecil**: Pustaka murni tanpa dependensi eksternal yang berat.
- **Standar Validasi HTML5 & Schema**: Mendukung validasi bawaan browser maupun integrasi skema pihak ketiga (Zod, Yup, Valibot).
- **Penanganan Komponen Terkontrol**: Menyediakan komponen `<Controller />` untuk mengintegrasikan library pihak ketiga (HeroUI, Shadcn/UI, React Select, DatePicker).

---

## 2. Instalasi & Setup

```bash
npm install react-hook-form @hookform/resolvers zod
```

---

## 3. Pola Implementasi (Production Recipes)

### Resep 1: Formulir Lengkap dengan Integrasi Zod Schema
Formulir profil pengguna dengan validasi real-time dan pesan error:

```tsx
"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";

const ProfileSchema = z.object({
  fullName: z.string().min(3, "Nama lengkap minimal 3 karakter"),
  email: z.string().email("Format email tidak valid"),
  bio: z.string().max(200, "Bio maksimal 200 karakter").optional(),
});

type ProfileFormData = z.infer<typeof ProfileSchema>;

export function ProfileForm() {
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    reset,
  } = useForm<ProfileFormData>({
    resolver: zodResolver(ProfileSchema),
    defaultValues: {
      fullName: "",
      email: "",
      bio: "",
    },
    mode: "onBlur", // Validasi saat pengguna meninggalkan field
  });

  const onSubmit = async (data: ProfileFormData) => {
    try {
      const res = await fetch("/api/user/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });

      if (!res.ok) throw new Error("Gagal menyimpan profil");

      alert("Profil berhasil diperbarui!");
      reset(data);
    } catch (err: any) {
      alert(err.message);
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 max-w-md mx-auto p-6 bg-neutral-900 rounded-2xl border border-neutral-800">
      <div>
        <label className="block text-sm font-medium text-neutral-200 mb-1">
          Nama Lengkap
        </label>
        <input
          {...register("fullName")}
          className="w-full px-3 py-2 bg-neutral-950 border border-neutral-700 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
          placeholder="John Doe"
        />
        {errors.fullName && (
          <p className="text-rose-500 text-xs mt-1">{errors.fullName.message}</p>
        )}
      </div>

      <div>
        <label className="block text-sm font-medium text-neutral-200 mb-1">
          Alamat Email
        </label>
        <input
          {...register("email")}
          type="email"
          className="w-full px-3 py-2 bg-neutral-950 border border-neutral-700 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
          placeholder="john@example.com"
        />
        {errors.email && (
          <p className="text-rose-500 text-xs mt-1">{errors.email.message}</p>
        )}
      </div>

      <div>
        <label className="block text-sm font-medium text-neutral-200 mb-1">
          Bio Singkat
        </label>
        <textarea
          {...register("bio")}
          rows={3}
          className="w-full px-3 py-2 bg-neutral-950 border border-neutral-700 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
        {errors.bio && (
          <p className="text-rose-500 text-xs mt-1">{errors.bio.message}</p>
        )}
      </div>

      <button
        type="submit"
        disabled={isSubmitting}
        className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-medium rounded-lg transition disabled:opacity-50"
      >
        {isSubmitting ? "Menyimpan..." : "Simpan Perubahan"}
      </button>
    </form>
  );
}
```

---

### Resep 2: Integrasi Komponen UI Kustom Menggunakan `<Controller />`
Menghubungkan komponen Switch / Select kustom yang tidak memiliki native `ref`:

```tsx
import { useForm, Controller } from "react-hook-form";
import { Switch } from "@heroui/react";

export function NotificationSettingsForm() {
  const { control, handleSubmit } = useForm({
    defaultValues: { emailAlerts: true },
  });

  return (
    <form onSubmit={handleSubmit((d) => console.log(d))}>
      <Controller
        name="emailAlerts"
        control={control}
        render={({ field: { value, onChange } }) => (
          <Switch isSelected={value} onValueChange={onChange}>
            Terima Notifikasi Email
          </Switch>
        )}
      />
    </form>
  );
}
```

---

### Resep 3: Dynamic Field Arrays (Tambah / Hapus Item Dinamis)
Mengelola daftar dinamis seperti invoice items atau baris data pesanan:

```tsx
import { useForm, useFieldArray } from "react-hook-form";

export function InvoiceItemsForm() {
  const { register, control, handleSubmit } = useForm({
    defaultValues: {
      items: [{ description: "", price: 0 }],
    },
  });

  const { fields, append, remove } = useFieldArray({
    control,
    name: "items",
  });

  return (
    <form onSubmit={handleSubmit(console.log)} className="space-y-3">
      {fields.map((field, index) => (
        <div key={field.id} className="flex gap-2">
          <input
            {...register(`items.${index}.description` as const)}
            placeholder="Deskripsi Item"
            className="border p-2 rounded"
          />
          <input
            {...register(`items.${index}.price` as const, { valueAsNumber: true })}
            type="number"
            placeholder="Harga"
            className="border p-2 rounded w-28"
          />
          <button type="button" onClick={() => remove(index)} className="text-red-500">
            Hapus
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={() => append({ description: "", price: 0 })}
        className="bg-blue-600 text-white px-3 py-1 rounded"
      >
        + Tambah Item
      </button>
    </form>
  );
}
```

---

## 4. Best Practices Penggunaan React Hook Form

1. **Gunakan Mode Validasi yang Efisien**: Atur `mode: "onBlur"` atau `mode: "onChange"` setelah pengguna melakukan submit pertama kali (`reValidateMode: "onChange"`).
2. **Gunakan `key={field.id}` pada Field Array**: Selalu gunakan properti `field.id` bawaan dari `useFieldArray`, jangan gunakan index array sebagai React key agar input tidak tertukar saat dihapus.
3. **Optimalkan Re-render Nilai dengan `useWatch`**: Jika hanya butuh membaca satu nilai field untuk mengontrol tampilan kondisional, gunakan `useWatch({ control, name: 'fieldName' })` ketimbang `watch()` global.
