---
name: threejs-visualization
description: >-
  Build interactive 3D web experiences, scenes, particle systems, and 3D model viewers
  using Three.js, React Three Fiber (R3F), and Drei with WebGL optimization.
---

# Three.js 3D Visualization Specialist (`threejs-visualization`)

Skill ini digunakan untuk merancang dan membangun visualisasi tiga dimensi (**3D Web Experiences**) interaktif di browser menggunakan **Three.js** dan ekosistem modernnya (**React Three Fiber / R3F** dan **Drei**), mencakup pemuatan model 3D (`.gltf` / `.glb`), sistem partikel, pencahayaan realistis, material PBR, serta optimasi performa GPU WebGL.

---

## 1. Arsitektur Tiga Dimensi Web (Three.js & R3F)

```
[Canvas (WebGL Context)]
       │
       ├── [Perspective Camera] (Sudut pandang mata pengguna)
       ├── [Lights] (AmbientLight, DirectionalLight, SpotLight)
       └── [Scene Graph]
              ├── [Meshes] (Geometry + Material)
              ├── [3D Models] (GLTF/GLB import via useGLTF)
              └── [Environment & Controls] (OrbitControls, Stars, Sky)
```

---

## 2. Instalasi & Setup

```bash
# Instalasi Three.js dan wrapper deklaratif React
npm install three @react-three/fiber @react-three/drei
npm install -D @types/three
```

---

## 3. Pola Implementasi (Production Recipes)

### Resep 1: Interactive Floating 3D Geometric Shape (Hero 3D)
Objek geometri dengan rotasi terus-menerus dan respon interaksi kursor halus:

```tsx
"use client";

import { useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Float, OrbitControls, MeshDistortMaterial } from "@react-three/drei";
import * as THREE from "three";

function AnimatedSphere() {
  const meshRef = useRef<THREE.Mesh>(null);
  const [hovered, setHovered] = useState(false);

  useFrame((state, delta) => {
    if (meshRef.current) {
      meshRef.current.rotation.x += delta * 0.2;
      meshRef.current.rotation.y += delta * 0.3;
    }
  });

  return (
    <Float speed={2} rotationIntensity={1} floatIntensity={2}>
      <mesh
        ref={meshRef}
        scale={hovered ? 2.2 : 2.0}
        onPointerOver={() => setHovered(true)}
        onPointerOut={() => setHovered(false)}
      >
        <sphereGeometry args={[1, 64, 64]} />
        <MeshDistortMaterial
          color={hovered ? "#6366f1" : "#4f46e5"}
          attach="material"
          distort={0.4}
          speed={2}
          roughness={0.2}
          metalness={0.8}
        />
      </mesh>
    </Float>
  );
}

export function Hero3DScene() {
  return (
    <div className="w-full h-[500px] relative">
      <Canvas camera={{ position: [0, 0, 5], fov: 45 }}>
        <ambientLight intensity={0.7} />
        <directionalLight position={[10, 10, 5]} intensity={1.5} />
        <pointLight position={[-10, -10, -5]} intensity={0.5} color="#ec4899" />
        <AnimatedSphere />
        <OrbitControls enableZoom={false} autoRotate autoRotateSpeed={0.5} />
      </Canvas>
    </div>
  );
}
```

---

### Resep 2: 3D Model Viewer (.GLB/.GLTF) dengan Suspense Loading
Memuat model produk 3D dengan fallback indikator progres muat:

```tsx
"use client";

import { Suspense } from "react";
import { Canvas } from "@react-three/fiber";
import { useGLTF, OrbitControls, Stage, Center } from "@react-three/drei";

function Model({ url }: { url: string }) {
  const { scene } = useGLTF(url);
  return <primitive object={scene} />;
}

export function Product3DViewer({ modelUrl }: { modelUrl: string }) {
  return (
    <div className="w-full h-96 bg-neutral-950 rounded-2xl overflow-hidden border border-neutral-800">
      <Canvas shadows dpr={[1, 2]} camera={{ position: [0, 0, 4], fov: 50 }}>
        <Suspense fallback={null}>
          <Stage environment="city" intensity={0.6}>
            <Center>
              <Model url={modelUrl} />
            </Center>
          </Stage>
        </Suspense>
        <OrbitControls makeDefault minPolarAngle={0} maxPolarAngle={Math.PI / 2} />
      </Canvas>
    </div>
  );
}

// Pre-load model untuk mempercepat interaksi
useGLTF.preload("/models/product.glb");
```

---

### Resep 3: Interactive Particle Field (Background Partikel 3D)
```tsx
"use client";

import { useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import * as THREE from "three";

function Particles({ count = 2000 }) {
  const points = useRef<THREE.Points>(null);

  const particlesPosition = useMemo(() => {
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 15;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 15;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 15;
    }
    return positions;
  }, [count]);

  useFrame((_, delta) => {
    if (points.current) {
      points.current.rotation.y += delta * 0.05;
      points.current.rotation.x += delta * 0.02;
    }
  });

  return (
    <points ref={points}>
      <bufferGeometry>
        <bufferAttribute
          attach="attributes-position"
          args={[particlesPosition, 3]}
        />
      </bufferGeometry>
      <pointsMaterial
        size={0.03}
        color="#818cf8"
        sizeAttenuation
        transparent
        opacity={0.8}
      />
    </points>
  );
}

export function ParticleBackground() {
  return (
    <div className="absolute inset-0 pointer-events-none">
      <Canvas camera={{ position: [0, 0, 6] }}>
        <Particles />
      </Canvas>
    </div>
  );
}
```

---

## 4. Best Practices Optimasi Kinerja 3D (WebGL)

1. **Pixel Ratio Clamping**: Batasi nilai pixel ratio pada canvas (`dpr={[1, 2]}`) agar GPU ponsel tidak dipaksa merender pada resolusi 3x/4x yang menguras baterai.
2. **Model Optimization**: Kompresi model GLTF menggunakan **Draco Compression** atau **Meshopt** menggunakan alat seperti `gltf-pipeline` atau `gltfpack`.
3. **Pembersihan Memori (Dispose)**: Pastikan tekstur dan geometri dibersihkan saat komponen di-unmount agar tidak terjadi kebocoran memori GPU (*WebGL memory leaks*).
