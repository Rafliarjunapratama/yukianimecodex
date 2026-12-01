---
name: tanstack-query
description: >-
  Manage asynchronous server state, smart caching, data fetching, mutations,
  optimistic UI updates, and query invalidation using TanStack Query (React Query v5).
---

# TanStack Query (React Query) Specialist (`tanstack-query`)

Skill ini digunakan untuk mengelola sinkronisasi status server asinkron (*server state management*), pengambilan data pintar (*smart data fetching*), sistem caching otomatis, pembaruan antarmuka optimis (*optimistic updates*), serta pembatalan dan invalidasi kueri menggunakan **TanStack Query (React Query v5)**.

---

## 1. Filosofi & Peran Server State

- **Pemisahan Client vs Server State**: TanStack Query menangani status data eksternal yang di-cache di client (status sinkronisasi, caching, loading, refetch di latar belakang), membebaskan state manager seperti Redux/Zustand hanya untuk status UI lokal murni.
- **Deduplikasi Request**: Beberapa komponen yang meminta data API yang sama dalam milidetik yang sama hanya akan memicu satu panggilan jaringan HTTP.
- **Window Focus Refetching**: Otomatis memperbarui data yang usang saat pengguna kembali membuka tab browser.

---

## 2. Instalasi & Setup

```bash
npm install @tanstack/react-query
npm install -D @tanstack/react-query-devtools
```

### Konfigurasi QueryClient Provider (`app/providers.tsx`):
```tsx
"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import { useState } from "react";

export function ReactQueryProvider({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 1000 * 60 * 5, // Data dianggap segar selama 5 menit
            gcTime: 1000 * 60 * 15,    // Cache disimpan selama 15 menit
            retry: 2,                  // Coba ulang maksimal 2 kali jika gagal
            refetchOnWindowFocus: false,
          },
        },
      })
  );

  return (
    <QueryClientProvider client={queryClient}>
      {children}
      <ReactQueryDevtools initialIsOpen={false} />
    </QueryClientProvider>
  );
}
```

---

## 3. Pola Implementasi (Production Recipes)

### Resep 1: Standar Data Fetching dengan Type-Safe Query Keys
Mengorganisir query keys secara terpusat untuk menghindari string typo:

```typescript
// features/products/queries.ts
import { useQuery } from "@tanstack/react-query";

export const productKeys = {
  all: ["products"] as const,
  lists: () => [...productKeys.all, "list"] as const,
  list: (filters: { category?: string; page: number }) =>
    [...productKeys.lists(), filters] as const,
  details: () => [...productKeys.all, "detail"] as const,
  detail: (id: string) => [...productKeys.details(), id] as const,
};

async function fetchProduct(id: string) {
  const res = await fetch(`/api/products/${id}`);
  if (!res.ok) throw new Error("Gagal memuat produk");
  return res.json();
}

export function useProductDetail(id: string) {
  return useQuery({
    queryKey: productKeys.detail(id),
    queryFn: () => fetchProduct(id),
    enabled: Boolean(id), // Hanya eksekusi jika id tersedia
  });
}
```

---

### Resep 2: Mutation dengan Optimistic Updates (Like / Bookmark Action)
Mengubah UI seketika sebelum respon server tiba, dan rollback otomatis jika gagal:

```typescript
// features/posts/useLikePost.ts
import { useMutation, useQueryClient } from "@tanstack/react-query";

interface Post {
  id: string;
  title: string;
  likesCount: number;
  isLiked: boolean;
}

export function useLikePost(postId: string) {
  const queryClient = useQueryClient();
  const queryKey = ["posts", postId];

  return useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/posts/${postId}/like`, { method: "POST" });
      if (!res.ok) throw new Error("Gagal menyukai postingan");
      return res.json();
    },
    // 1. Dijalankan sesaat sebelum request HTTP dikirim
    onMutate: async () => {
      // Batalkan kueri yang sedang berjalan agar tidak menimpa optimasi
      await queryClient.cancelQueries({ queryKey });

      // Ambil snapshot data lama untuk rollback
      const previousPost = queryClient.getQueryData<Post>(queryKey);

      // Mutasi cache optimistik secara langsung
      if (previousPost) {
        queryClient.setQueryData<Post>(queryKey, {
          ...previousPost,
          likesCount: previousPost.isLiked
            ? previousPost.likesCount - 1
            : previousPost.likesCount + 1,
          isLiked: !previousPost.isLiked,
        });
      }

      return { previousPost };
    },
    // 2. Jika mutasi gagal, pulihkan cache ke kondisi semula
    onError: (err, newTodo, context) => {
      if (context?.previousPost) {
        queryClient.setQueryData(queryKey, context.previousPost);
      }
    },
    // 3. Selalu sinkronkan kembali dengan data server setelah selesai
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey });
    },
  });
}
```

---

## 4. Best Practices Penggunaan TanStack Query

1. **Gunakan Query Key Factories**: Hindari penulisan string bebas seperti `["todos", id]`; gunakan objek terstruktur agar mudah melakukan invalidasi massal (`queryClient.invalidateQueries({ queryKey: productKeys.lists() })`).
2. **Pisahkan Logika Query ke Custom Hooks**: Jangan menulis `useQuery` langsung di dalam komponen visual JSX. Bungkus ke dalam `useUsers()`, `useUpdateProfile()` agar kode UI tetap bersih.
3. **Manfaatkan Prefetching**: Panggil `queryClient.prefetchQuery()` saat user mengarahkan kursor (*hover*) ke tombol tautan halaman berikutnya untuk loading instan (*zero-latency navigation*).
