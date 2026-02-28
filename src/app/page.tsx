'use client';
import { useState } from 'react';
import { SceneLoader } from './components/SceneLoader';
import { Play, Github } from 'lucide-react';
import { AnalyzeResponse } from './lib/types';

export default function Home() {
    const [url, setUrl] = useState('');
    const [data, setData] = useState<AnalyzeResponse | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    const handleAnalyze = async () => {
        if (!url) return;
        setLoading(true);
        setError('');

        try {
            // For now, we simulate fetching based on the URL
            // In Phase 2, this will send the repo URL to the backend
            const res = await fetch(`/api/analyze?repo=${encodeURIComponent(url)}`);
            if (!res.ok) throw new Error('Analysis failed');
            const json = await res.json() as AnalyzeResponse;
            setData(json);
        } catch (err) {
            console.error(err);
            setError('Failed to load repository data.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <main className="w-full h-screen bg-slate-950 overflow-hidden relative">
            {/* 3D Scene Layer */}
            <div className="absolute inset-0 z-0">
                {data ? (
                    <SceneLoader data={data} />
                ) : (
                    <div className="w-full h-full flex items-center justify-center">
                        <div className="text-slate-600 text-center">
                            <div className="text-6xl mb-4">🎨</div>
                            <p className="text-xl">Enter a GitHub repo to visualize</p>
                        </div>
                    </div>
                )}
            </div>

            {/* UI Overlay */}
            <div className="absolute top-0 left-0 w-full p-6 z-10 flex justify-between items-start pointer-events-none">
                <div>
                    <h1 className="text-5xl font-bold text-white tracking-tighter drop-shadow-2xl">
                        Code Flow <span className="text-blue-500">Animator</span>
                    </h1>
                    <p className="text-slate-400 mt-2 text-lg font-light max-w-md drop-shadow-md">
                        Enter a GitHub repository to visualize its architecture as a living, breathing estate.
                    </p>
                </div>

                {/* Status Indicator */}
                {loading && (
                    <div className="bg-slate-900/80 backdrop-blur text-blue-400 px-4 py-2 rounded-full border border-blue-500/30 animate-pulse">
                        Scanning Repository...
                    </div>
                )}
            </div>

            {/* Input Control Center */}
            <div className="absolute bottom-10 left-1/2 -translate-x-1/2 z-20 w-full max-w-2xl px-4 pointer-events-auto">
                <div className="bg-slate-900/90 backdrop-blur-xl border border-slate-700/50 p-2 rounded-2xl shadow-2xl flex gap-2">
                    <div className="relative flex-1 group">
                        <Github className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 group-focus-within:text-blue-400 transition-colors" size={20} />
                        <input
                            type="text"
                            placeholder="https://github.com/username/repository"
                            className="w-full bg-slate-800/50 text-white pl-10 pr-4 py-3 rounded-xl border border-transparent focus:border-blue-500/50 focus:bg-slate-800 focus:outline-none transition-all placeholder:text-slate-600"
                            value={url}
                            onChange={(e) => setUrl(e.target.value)}
                            onKeyDown={(e) => e.key === 'Enter' && handleAnalyze()}
                        />
                    </div>
                    <button
                        onClick={handleAnalyze}
                        disabled={loading || !url}
                        className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed text-white px-6 py-2 rounded-xl font-medium transition-all flex items-center gap-2 shadow-lg shadow-blue-900/20 active:scale-95"
                    >
                        {loading ? 'Analyzing...' : <><Play size={18} fill="currentColor" /> Visualize</>}
                    </button>
                </div>

                {error && (
                    <div className="mt-4 text-center text-red-400 bg-red-950/50 py-2 rounded-lg border border-red-900/50 backdrop-blur text-sm">
                        {error}
                    </div>
                )}
            </div>
        </main>
    );
}
