---
name: react-flow
description: >-
  Build interactive node-based editors, visual workflows, mind maps, and system architecture
  diagrams using React Flow (@xyflow/react) with custom nodes, edges, and controls.
---

# React Flow Interactive Diagram Specialist (`react-flow`)

Skill ini digunakan untuk merancang dan membangun kanvas diagram interaktif berbasis node (**Node-Based Editors & Visual Workflows**), automasi pipeline, bagan alir logika sistem (*decision trees*), dan visualisasi jaringan dinamis menggunakan pustaka **React Flow** (`@xyflow/react`).

---

## 1. Konsep Utama React Flow

- **Nodes**: Objek data yang merepresentasikan titik atau kotak proses (bisa berupa teks sederhana atau komponen React kompleks kustom).
- **Edges**: Garis penghubung yang mengaitkan antar-node (bisa berupa garis lurus, kurva bezier, beranimasi, atau memiliki label interaktif).
- **Handles**: Titik colokan koneksi tempat edge dimulai (`source`) dan berakhir (`target`).
- **Canvas Controls**: Navigasi zoom, pan, minimap, background grid, dan kontrol layar penuh bawaan.

---

## 2. Instalasi & Setup

```bash
# Instalasi pustaka resmi xyflow (React Flow v12+)
npm install @xyflow/react
```

### Import Stylesheet Wajib:
Pastikan stylesheet bawaan diimpor di file layout utama atau root komponen:
```tsx
import "@xyflow/react/dist/style.css";
```

---

## 3. Pola Implementasi (Production Recipes)

### Resep 1: Alur Kerja Automasi dengan Custom Node Kustom
Membuat node visual dengan status badge, ikon Lucide, dan titik handle:

```tsx
"use client";

import React, { useCallback, useMemo } from "react";
import {
  ReactFlow,
  MiniMap,
  Controls,
  Background,
  useNodesState,
  useEdgesState,
  addEdge,
  Handle,
  Position,
  Connection,
  Edge,
  Node,
} from "@xyflow/react";
import { Play, CheckCircle2, Zap } from "lucide-react";

// 1. Definisikan Custom Node
const TriggerNode = ({ data }: { data: { label: string; description: string } }) => {
  return (
    <div className="bg-neutral-900 border border-neutral-700 rounded-xl p-4 shadow-xl min-w-[200px]">
      <div className="flex items-center space-x-2 text-amber-400 mb-2">
        <Zap className="w-4 h-4" />
        <span className="text-xs font-bold uppercase tracking-wider">Trigger</span>
      </div>
      <h4 className="text-sm font-semibold text-white">{data.label}</h4>
      <p className="text-xs text-neutral-400 mt-1">{data.description}</p>
      
      {/* Colokan Output */}
      <Handle
        type="source"
        position={Position.Bottom}
        className="w-3 h-3 bg-amber-500 border-2 border-neutral-900"
      />
    </div>
  );
};

const ActionNode = ({ data }: { data: { label: string; status: string } }) => {
  return (
    <div className="bg-neutral-900 border border-neutral-700 rounded-xl p-4 shadow-xl min-w-[200px]">
      {/* Colokan Input */}
      <Handle
        type="target"
        position={Position.Top}
        className="w-3 h-3 bg-indigo-500 border-2 border-neutral-900"
      />
      
      <div className="flex items-center space-x-2 text-indigo-400 mb-2">
        <Play className="w-4 h-4" />
        <span className="text-xs font-bold uppercase tracking-wider">Action</span>
      </div>
      <h4 className="text-sm font-semibold text-white">{data.label}</h4>
      <div className="flex items-center space-x-1 text-emerald-400 text-xs mt-2">
        <CheckCircle2 className="w-3.5 h-3.5" />
        <span>{data.status}</span>
      </div>
    </div>
  );
};

// 2. Initial Data
const initialNodes: Node[] = [
  {
    id: "1",
    type: "triggerNode",
    position: { x: 250, y: 50 },
    data: { label: "Pesanan Baru Masuk", description: "Webhook event e-commerce" },
  },
  {
    id: "2",
    type: "actionNode",
    position: { x: 250, y: 220 },
    data: { label: "Kirim Notifikasi WhatsApp", status: "Siap Eksekusi" },
  },
];

const initialEdges: Edge[] = [
  {
    id: "e1-2",
    source: "1",
    target: "2",
    animated: true,
    style: { stroke: "#6366f1", strokeWidth: 2 },
  },
];

// 3. Main Workflow Canvas
export function WorkflowEditor() {
  const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges);

  const nodeTypes = useMemo(
    () => ({
      triggerNode: TriggerNode,
      actionNode: ActionNode,
    }),
    []
  );

  const onConnect = useCallback(
    (params: Connection) => setEdges((eds) => addEdge({ ...params, animated: true }, eds)),
    [setEdges]
  );

  return (
    <div className="w-full h-[600px] bg-neutral-950 rounded-2xl border border-neutral-800 overflow-hidden">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        nodeTypes={nodeTypes}
        fitView
      >
        <Controls className="bg-neutral-900 border-neutral-800 text-white fill-white" />
        <MiniMap
          nodeColor="#404040"
          className="bg-neutral-900 border-neutral-800"
          maskColor="rgba(0, 0, 0, 0.6)"
        />
        <Background color="#262626" gap={16} />
      </ReactFlow>
    </div>
  );
}
```

---

## 4. Best Practices Pembuatan Diagram Node

1. **Gunakan `useMemo` untuk Definisi `nodeTypes`**: Menghindari re-render kanvas yang tidak perlu setiap kali state berubah.
2. **Kustomisasi Handle ID**: Jika sebuah node memiliki beberapa colokan keluaran (misal: percabangan `TRUE` dan `FALSE`), gunakan properti `id` unik pada setiap `<Handle id="branch-yes" ... />`.
3. **Penyimpanan State Alur Kerja (JSON Export)**: Simpan objek `{ nodes, edges }` ke database untuk memungkinkan fitur simpan dan muat kembali (*save/load pipeline*).
