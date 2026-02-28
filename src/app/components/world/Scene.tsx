'use client';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Environment } from '@react-three/drei';
import { CodeHouse } from './CodeHouse';
import { ErrorBoundary, FallbackProps } from 'react-error-boundary';
import { AnalyzeResponse } from '@/app/lib/types';

function Fallback({ error }: FallbackProps) {
    return (
        <div className="text-red-500 font-bold p-10 bg-black/50 rounded-xl">
            3D Error: {error instanceof Error ? error.message : String(error)}
        </div>
    );
}

export default function Scene({ data }: { data: AnalyzeResponse }) {
    const nodes = data?.nodes || [];
    const edges = data?.edges || [];

    return (
        <div className="w-full h-screen bg-slate-950 flex items-center justify-center">
            <ErrorBoundary FallbackComponent={Fallback}>
                <Canvas camera={{ position: [0, 2, 10], fov: 50 }}>
                    {/* Enhanced lighting setup */}
                    <ambientLight intensity={0.4} />
                    <directionalLight position={[5, 8, 5]} intensity={1} castShadow />
                    <pointLight position={[-5, 5, -5]} intensity={0.5} color="#60a5fa" />
                    <pointLight position={[5, -3, 5]} intensity={0.3} color="#8b5cf6" />

                    {/* Subtle fog for depth */}
                    <fog attach="fog" args={['#0f172a', 10, 30]} />

                    <CodeHouse nodes={nodes} edges={edges} />

                    <Environment preset="night" />
                    <OrbitControls
                        makeDefault
                        enableDamping
                        dampingFactor={0.05}
                        minDistance={5}
                        maxDistance={20}
                        maxPolarAngle={Math.PI / 2}
                    />
                </Canvas>
            </ErrorBoundary>
        </div>
    );
}
