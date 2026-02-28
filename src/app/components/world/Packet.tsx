'use client';
import { useRef, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { Vector3, Mesh } from 'three';

interface PacketProps {
    path: [number, number, number][]; // Array of coordinates
    speed?: number;
    color?: string;
}

function SingleParticle({ points, speed, color, offset = 0 }: { points: Vector3[], speed: number, color: string, offset?: number }) {
    const meshRef = useRef<Mesh>(null);
    const progress = useRef(offset);

    useFrame((state, delta) => {
        if (!meshRef.current || points.length < 2) return;

        // Advance progress
        progress.current += speed * delta;

        // Check completion
        if (progress.current >= points.length - 1) {
            progress.current = 0;
        }

        // Determine current segment
        const currentSegmentIndex = Math.floor(progress.current);
        const segmentProgress = progress.current - currentSegmentIndex;

        // Get start and end points of current segment
        const start = points[currentSegmentIndex];
        const end = points[Math.min(currentSegmentIndex + 1, points.length - 1)];

        // Lerp position
        meshRef.current.position.lerpVectors(start, end, segmentProgress);
    });

    return (
        <mesh ref={meshRef} position={points[0]}>
            <sphereGeometry args={[0.15, 12, 12]} />
            <meshStandardMaterial
                color={color}
                emissive={color}
                emissiveIntensity={3}
                toneMapped={false}
                transparent
                opacity={0.9}
            />
            <pointLight distance={2} intensity={3} color={color} decay={2} />
        </mesh>
    );
}

export function Packet({ path, speed = 2, color = '#facc15' }: PacketProps) {
    // Convert basic arrays to Vector3 objects for easier math
    const points = useMemo(() => path.map(p => new Vector3(...p)), [path]);

    // Multiple particles with staggered offsets
    const particleCount = 3;
    const particles = useMemo(() => {
        return Array.from({ length: particleCount }, (_, i) => ({
            offset: (i / particleCount) * (points.length - 1),
            color: i === 0 ? color : i === 1 ? '#60a5fa' : '#34d399',
        }));
    }, [particleCount, points.length, color]);

    return (
        <>
            {particles.map((particle, i) => (
                <SingleParticle
                    key={i}
                    points={points}
                    speed={speed}
                    color={particle.color}
                    offset={particle.offset}
                />
            ))}
        </>
    );
}
