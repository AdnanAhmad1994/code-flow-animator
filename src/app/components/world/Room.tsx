'use client';
import { useRef, useState } from 'react';
import { Text } from '@react-three/drei';
import { Mesh, MeshStandardMaterial } from 'three';
import { useFrame } from '@react-three/fiber';

interface RoomProps {
  name: string;
  type: 'UI' | 'Logic' | 'Data';
  position: [number, number, number];
}

const COLOR_MAP = {
  UI: '#3b82f6', // Blue
  Logic: '#10b981', // Emerald
  Data: '#f59e0b', // Amber
};

export function Room({ name, type, position }: RoomProps) {
  const meshRef = useRef<Mesh>(null);
  const glowRef = useRef<Mesh>(null);
  const [hovered, setHovered] = useState(false);

  // Pulsing glow animation
  useFrame((state) => {
    if (!meshRef.current || !glowRef.current) return;

    // Gentle pulse
    const scale = 1 + Math.sin(state.clock.elapsedTime * 2) * 0.05;
    meshRef.current.scale.set(scale, scale, scale);

    // Glow intensity pulse
    const glowIntensity = 0.5 + Math.sin(state.clock.elapsedTime * 3) * 0.3;
    const material = glowRef.current.material;
    if (material instanceof MeshStandardMaterial) {
      material.emissiveIntensity = glowIntensity;
    }
  });

  return (
    <group position={position}>
      {/* Label above card */}
      <Text
        position={[0, 2, 0]}
        fontSize={0.35}
        color="white"
        anchorX="center"
        anchorY="middle"
        outlineWidth={0.02}
        outlineColor="#000"
      >
        {name}
      </Text>

      {/* Type label */}
      <Text
        position={[0, 1.5, 0]}
        fontSize={0.18}
        color="#aaa"
        anchorX="center"
        anchorY="middle"
      >
        {type}
      </Text>

      {/* Outer glow effect */}
      <mesh ref={glowRef} position={[0, 0, 0]}>
        <boxGeometry args={[2.4, 1.4, 0.3]} />
        <meshStandardMaterial
          color={COLOR_MAP[type] || '#888'}
          emissive={COLOR_MAP[type] || '#888'}
          emissiveIntensity={0.5}
          transparent
          opacity={0.3}
        />
      </mesh>

      {/* Main card structure - roadmap style */}
      <mesh
        ref={meshRef}
        onPointerOver={() => setHovered(true)}
        onPointerOut={() => setHovered(false)}
      >
        <boxGeometry args={[2.2, 1.2, 0.2]} />
        <meshStandardMaterial
          color={hovered ? '#ffffff' : COLOR_MAP[type] || '#888'}
          roughness={0.3}
          metalness={0.6}
          emissive={COLOR_MAP[type] || '#888'}
          emissiveIntensity={hovered ? 0.8 : 0.3}
        />
      </mesh>

    </group>
  );
}
