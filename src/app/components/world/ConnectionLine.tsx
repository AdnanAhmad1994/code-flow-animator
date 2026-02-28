'use client';
import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import { Vector3 } from 'three';

interface ConnectionLineProps {
  start: [number, number, number];
  end: [number, number, number];
  color?: string;
}

export function ConnectionLine({ start, end, color = '#666' }: ConnectionLineProps) {
  const lineRef = useRef<{ material?: { opacity: number } } | null>(null);

  // Animate line opacity/dash
  useFrame((state) => {
    if (!lineRef.current?.material) return;

    // Pulsing effect
    const opacity = 0.3 + Math.sin(state.clock.elapsedTime * 2) * 0.2;
    if (typeof lineRef.current.material.opacity === 'number') {
      lineRef.current.material.opacity = opacity;
    }
  });

  // Create curved path
  const points: Vector3[] = [];
  const startVec = new Vector3(...start);
  const endVec = new Vector3(...end);

  // Generate bezier-like curve
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    const x = startVec.x + (endVec.x - startVec.x) * t;
    const z = startVec.z + (endVec.z - startVec.z) * t;
    const y = startVec.y + (endVec.y - startVec.y) * t + Math.sin(t * Math.PI) * -0.5;
    points.push(new Vector3(x, y, z));
  }

  return (
    <>
      <Line
        ref={lineRef}
        points={points}
        color={color}
        lineWidth={2}
        transparent
        opacity={0.5}
        dashed
        dashScale={2}
        dashSize={0.5}
        gapSize={0.3}
      />
    </>
  );
}
