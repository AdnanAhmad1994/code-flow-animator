'use client';

import dynamic from 'next/dynamic';
import { AnalyzeResponse } from '@/app/lib/types';

const Scene = dynamic(() => import('./world/Scene'), {
    ssr: false,
    loading: () => <div className="text-white text-center pt-20">Loading 3D Engine...</div>
});

export function SceneLoader({ data }: { data: AnalyzeResponse }) {
    return <Scene data={data} />;
}
