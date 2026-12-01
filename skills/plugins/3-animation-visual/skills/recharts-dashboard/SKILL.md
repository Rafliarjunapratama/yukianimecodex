---
name: recharts-dashboard
description: >-
  Build responsive, interactive analytical dashboard charts, KPI cards, and data visualizations
  using Recharts, custom tooltips, gradients, and dark mode styling.
---

# Recharts Dashboard Specialist (`recharts-dashboard`)

Skill ini digunakan untuk merancang dan membangun grafik dasbor analitik (*dashboard data visualizations*), visualisasi metrik bisnis, dan grafik performa interaktif menggunakan pustaka **Recharts** pada ekosistem React dan Next.js, mencakup grafik area (*AreaChart*), grafik batang (*BarChart*), garis tren (*LineChart*), kustomisasi tooltip, dan adaptasi tema gelap.

---

## 1. Jenis Grafik Utama Recharts

| Jenis Grafik | Komponen Recharts | Skenario Terbaik |
| :--- | :--- | :--- |
| **Area Chart** | `<AreaChart>`, `<Area>` | Pendapatan berkala (MRR/ARR), volume transaksi dengan efek gradient |
| **Bar Chart** | `<BarChart>`, `<Bar>` | Perbandingan penjualan antar kategori produk, performa tim bulanan |
| **Line Chart** | `<LineChart>`, `<Line>` | Fluktuasi harga saham, metrik latensi server, suhu perangkat |
| **Donut / Pie** | `<PieChart>`, `<Pie>`, `<Cell>` | Pembagian alokasi anggaran, persentase pangsa pasar |
| **Composed Chart** | `<ComposedChart>` | Menggabungkan Bar (target kuota) dan Line (capaian riil) |

---

## 2. Instalasi & Setup

```bash
npm install recharts
```

---

## 3. Pola Implementasi (Production Recipes)

### Resep 1: Area Chart Pendapatan dengan Gradient Glow & Custom Tooltip
Grafik tren keuangan responsif dengan tooltip informasi mendalam:

```tsx
"use client";

import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

interface RevenueData {
  month: string;
  revenue: number;
  expenses: number;
}

const CustomTooltip = ({ active, payload, label }: any) => {
  if (active && payload && payload.length) {
    return (
      <div className="bg-neutral-900 border border-neutral-800 p-3 rounded-lg shadow-xl text-xs">
        <p className="font-semibold text-neutral-200 mb-1">{label}</p>
        <p className="text-emerald-400">
          Pendapatan: ${payload[0].value.toLocaleString()}
        </p>
        <p className="text-rose-400">
          Pengeluaran: ${payload[1].value.toLocaleString()}
        </p>
      </div>
    );
  }
  return null;
};

export function RevenueAnalyticsChart({ data }: { data: RevenueData[] }) {
  return (
    <div className="w-full h-80 bg-neutral-950 p-4 rounded-2xl border border-neutral-800">
      <h3 className="text-base font-semibold text-white mb-4">Arus Kas Bulanan</h3>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
          <defs>
            <linearGradient id="revenueGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#10b981" stopOpacity={0.4} />
              <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
            </linearGradient>
            <linearGradient id="expensesGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.3} />
              <stop offset="95%" stopColor="#f43f5e" stopOpacity={0.0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#262626" vertical={false} />
          <XAxis
            dataKey="month"
            stroke="#737373"
            fontSize={12}
            tickLine={false}
            axisLine={false}
          />
          <YAxis
            stroke="#737373"
            fontSize={12}
            tickLine={false}
            axisLine={false}
            tickFormatter={(val) => `$${val / 1000}k`}
          />
          <Tooltip content={<CustomTooltip />} />
          <Area
            type="monotone"
            dataKey="revenue"
            stroke="#10b981"
            strokeWidth={2}
            fillOpacity={1}
            fill="url(#revenueGradient)"
          />
          <Area
            type="monotone"
            dataKey="expenses"
            stroke="#f43f5e"
            strokeWidth={2}
            fillOpacity={1}
            fill="url(#expensesGradient)"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
```

---

### Resep 2: Rounded Bar Chart dengan Nilai Target
Grafik perbandingan batang vertikal dengan sudut melengkung modern:

```tsx
"use client";

import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";

const data = [
  { day: "Sen", sales: 45 },
  { day: "Sel", sales: 52 },
  { day: "Rab", sales: 38 },
  { day: "Kam", sales: 65 },
  { day: "Jum", sales: 84 },
  { day: "Sab", sales: 90 },
  { day: "Min", sales: 70 },
];

export function DailySalesBarChart() {
  return (
    <div className="w-full h-72 bg-neutral-950 p-4 rounded-2xl border border-neutral-800">
      <h3 className="text-base font-semibold text-white mb-4">Penjualan Harian</h3>
      <ResponsiveContainer width="100%" height="85%">
        <BarChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke="#262626" vertical={false} />
          <XAxis dataKey="day" stroke="#737373" fontSize={12} axisLine={false} tickLine={false} />
          <YAxis stroke="#737373" fontSize={12} axisLine={false} tickLine={false} />
          <Tooltip
            cursor={{ fill: "rgba(255, 255, 255, 0.05)" }}
            contentStyle={{ backgroundColor: "#171717", borderColor: "#262626", borderRadius: "8px" }}
          />
          <Bar dataKey="sales" fill="#6366f1" radius={[6, 6, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
```

---

## 4. Best Practices Visualisasi Data Recharts

1. **Selalu Bungkus dengan `<ResponsiveContainer>`**: Wajib menyertakan kontainer pembungkus dengan tinggi eksplisit (misal `h-80`) agar grafik fleksibel mengikuti perubahan resolusi layar.
2. **Format Angka Sumbu (Axis Formatting)**: Gunakan fungsi `tickFormatter` untuk menyederhanakan angka besar (misal `$100k` bukan `$100000`).
3. **Penyederhanaan Titik Data**: Batasi jumlah titik sumbu X pada perangkat mobile agar teks label tidak saling bertumpuk (*overlapping*).
