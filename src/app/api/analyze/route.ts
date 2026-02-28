import { NextResponse } from 'next/server';
import { generateMetaphors, MetaphorResult } from '@/app/lib/gemini';
import {
    fetchGitHubRepo,
    fetchGitHubFileContent,
    categorizeFiles,
    detectFileType,
    GitHubFile,
} from '@/app/lib/github';
import { buildDependencyGraph, detectLanguage } from '@/app/lib/dependencyParser';
import { NodeType } from '@/app/lib/types';

interface GraphNode {
    id: string;
    name: string;
    fullPath: string;
    type: NodeType;
}

interface GraphEdge {
    source: string;
    target: string;
}

interface EnrichedNode extends GraphNode {
    metaphor: string;
    description: string;
}

const MOCK_NODES: GraphNode[] = [
    { id: '1', name: 'Frontend UI', fullPath: 'ui/frontend', type: 'UI' },
    { id: '2', name: 'API Gateway', fullPath: 'api/gateway', type: 'Logic' },
    { id: '3', name: 'Auth Service', fullPath: 'services/auth', type: 'Logic' },
    { id: '4', name: 'User Database', fullPath: 'data/users', type: 'Data' },
    { id: '5', name: 'Cache Layer', fullPath: 'data/cache', type: 'Data' },
    { id: '6', name: 'Analytics', fullPath: 'services/analytics', type: 'Logic' },
];

const MOCK_EDGES: GraphEdge[] = [
    { source: '1', target: '2' },
    { source: '2', target: '3' },
    { source: '3', target: '4' },
    { source: '2', target: '5' },
    { source: '5', target: '4' },
    { source: '2', target: '6' },
];

const MAX_ANALYSIS_FILES = 40;
const MAX_VISUAL_NODES = 30;
const CONTENT_FETCH_CONCURRENCY = 6;
const ANALYSIS_CACHE_TTL_MS = 3 * 60 * 1000;
const MAX_ANALYSIS_CACHE_ENTRIES = 100;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 20;

interface AnalysisResponseBody {
    nodes: EnrichedNode[];
    edges: GraphEdge[];
    isMock: boolean;
    repoInfo?: {
        owner: string;
        repo: string;
        defaultBranch: string;
        totalFiles: number;
        analyzedFiles: number;
    };
    error?: string;
}

interface CachedAnalysisEntry {
    expiresAt: number;
    value: AnalysisResponseBody;
}

interface RateLimitEntry {
    windowStart: number;
    count: number;
}

const analysisCache = new Map<string, CachedAnalysisEntry>();
const analysisInFlight = new Map<string, Promise<AnalysisResponseBody>>();
const rateLimitMap = new Map<string, RateLimitEntry>();

function setAnalysisCache(cacheKey: string, payload: AnalysisResponseBody) {
    analysisCache.set(cacheKey, {
        expiresAt: Date.now() + ANALYSIS_CACHE_TTL_MS,
        value: payload,
    });
    while (analysisCache.size > MAX_ANALYSIS_CACHE_ENTRIES) {
        const oldestKey = analysisCache.keys().next().value;
        if (!oldestKey) {
            break;
        }
        analysisCache.delete(oldestKey);
    }
}

function getCachedAnalysis(cacheKey: string): AnalysisResponseBody | null {
    const cached = analysisCache.get(cacheKey);
    if (!cached) {
        return null;
    }
    if (cached.expiresAt <= Date.now()) {
        analysisCache.delete(cacheKey);
        return null;
    }
    return cached.value;
}

function normalizeRepoUrl(repoUrl: string): string {
    const parsed = new URL(repoUrl);
    parsed.search = '';
    parsed.hash = '';
    parsed.pathname = parsed.pathname.replace(/\/$/, '');
    return parsed.toString().toLowerCase();
}

function getRequesterId(request: Request): string {
    const forwardedFor = request.headers.get('x-forwarded-for');
    if (forwardedFor) {
        return forwardedFor.split(',')[0].trim();
    }
    return request.headers.get('x-real-ip') ?? 'unknown';
}

function isRateLimited(requesterId: string): boolean {
    const now = Date.now();
    const entry = rateLimitMap.get(requesterId);
    if (!entry || now - entry.windowStart > RATE_LIMIT_WINDOW_MS) {
        rateLimitMap.set(requesterId, {
            windowStart: now,
            count: 1,
        });
        return false;
    }

    if (entry.count >= RATE_LIMIT_MAX_REQUESTS) {
        return true;
    }

    entry.count += 1;
    return false;
}

async function mapWithConcurrency<T, R>(
    items: T[],
    concurrency: number,
    mapper: (item: T) => Promise<R>
): Promise<R[]> {
    if (items.length === 0) {
        return [];
    }

    const output: R[] = new Array(items.length);
    let cursor = 0;

    async function worker() {
        while (cursor < items.length) {
            const index = cursor;
            cursor += 1;
            output[index] = await mapper(items[index]);
        }
    }

    const workerCount = Math.min(concurrency, items.length);
    await Promise.all(Array.from({ length: workerCount }, () => worker()));
    return output;
}

function mergeMetaphors(nodes: GraphNode[], metaphors: MetaphorResult[], fallbackDescription: string): EnrichedNode[] {
    const metaphorById = new Map(metaphors.map((metaphor) => [metaphor.id, metaphor]));
    return nodes.map((node) => {
        const matched = metaphorById.get(node.id);
        return {
            ...node,
            metaphor: matched?.metaphor ?? 'Generic Room',
            description: matched?.description ?? fallbackDescription,
        };
    });
}

function fallbackEdgesFromFolder(nodes: GraphNode[]): GraphEdge[] {
    const sortedNodes = [...nodes].sort((a, b) => a.fullPath.localeCompare(b.fullPath));
    const edges: GraphEdge[] = [];
    for (let index = 0; index < sortedNodes.length - 1; index += 1) {
        const current = sortedNodes[index];
        const next = sortedNodes[index + 1];
        const currentFolder = current.fullPath.split('/').slice(0, -1).join('/');
        const nextFolder = next.fullPath.split('/').slice(0, -1).join('/');
        if (currentFolder === nextFolder) {
            edges.push({ source: current.id, target: next.id });
        }
    }
    return edges;
}

export async function GET(request: Request) {
    const { searchParams } = new URL(request.url);
    const repoUrl = searchParams.get('repo');

    if (!repoUrl || repoUrl === 'test' || !repoUrl.includes('github.com')) {
        const metaphors = await generateMetaphors(MOCK_NODES);
        const nodes = mergeMetaphors(MOCK_NODES, metaphors, 'Standard code block');
        return NextResponse.json({
            nodes,
            edges: MOCK_EDGES,
            isMock: true,
        });
    }

    try {
        const requesterId = getRequesterId(request);
        if (isRateLimited(requesterId)) {
            return NextResponse.json(
                {
                    nodes: [],
                    edges: [],
                    isMock: false,
                    error: 'Rate limit exceeded. Try again in about a minute.',
                },
                { status: 429 }
            );
        }

        const cacheKey = normalizeRepoUrl(repoUrl);
        const cached = getCachedAnalysis(cacheKey);
        if (cached) {
            return NextResponse.json(cached);
        }

        const inFlight = analysisInFlight.get(cacheKey);
        if (inFlight) {
            const sharedResult = await inFlight;
            return NextResponse.json(sharedResult);
        }

        const analysisPromise = (async (): Promise<AnalysisResponseBody> => {
            const repoData = await fetchGitHubRepo(repoUrl);
            if (!repoData) {
                throw new Error('Failed to fetch repository');
            }

            const { codeFiles } = categorizeFiles(repoData.files);
            const sortableFiles = [...codeFiles].sort((a, b) => a.path.localeCompare(b.path));
            const limitedFiles = sortableFiles.slice(0, MAX_ANALYSIS_FILES);

            const languageCapableFiles = limitedFiles.filter((file) => detectLanguage(file.path) !== 'unknown');
            const fileContents = await mapWithConcurrency(
                languageCapableFiles,
                CONTENT_FETCH_CONCURRENCY,
                async (file) => {
                    const content = await fetchGitHubFileContent(repoData, file.path);
                    const language = detectLanguage(file.path);
                    return { file, content, language };
                }
            );

            const fileMap = new Map<string, { content: string; language: string }>();
            fileContents.forEach(({ file, content, language }) => {
                if (content && language !== 'unknown') {
                    fileMap.set(file.path, { content, language });
                }
            });

            const selectedPaths = new Set<string>([...fileMap.keys()].slice(0, MAX_VISUAL_NODES));
            const selectedFiles: GitHubFile[] = languageCapableFiles
                .filter((file) => selectedPaths.has(file.path))
                .sort((a, b) => a.path.localeCompare(b.path));

            const nodes: GraphNode[] = selectedFiles.map((file, index) => ({
                id: String(index + 1),
                name: file.path.split('/').pop() || file.path,
                fullPath: file.path,
                type: detectFileType(file.path),
            }));

            const pathToNodeId = new Map(nodes.map((node) => [node.fullPath, node.id]));
            const dependencyEdges = buildDependencyGraph(fileMap, { includeFunctionCalls: false });
            const edges: GraphEdge[] = dependencyEdges
                .map((edge) => ({
                    source: pathToNodeId.get(edge.from) || '',
                    target: pathToNodeId.get(edge.to) || '',
                }))
                .filter((edge) => edge.source !== '' && edge.target !== '' && edge.source !== edge.target);

            const stableUniqueEdges = Array.from(
                new Map(edges.map((edge) => [`${edge.source}->${edge.target}`, edge])).values()
            );
            const graphEdges = stableUniqueEdges.length > 0 ? stableUniqueEdges : fallbackEdgesFromFolder(nodes);

            const metaphors = await generateMetaphors(nodes);
            const enrichedNodes = mergeMetaphors(nodes, metaphors, 'Code file');

            return {
                nodes: enrichedNodes,
                edges: graphEdges,
                isMock: false,
                repoInfo: {
                    owner: repoData.owner,
                    repo: repoData.repo,
                    defaultBranch: repoData.defaultBranch,
                    totalFiles: repoData.files.length,
                    analyzedFiles: fileMap.size,
                },
            };
        })();

        analysisInFlight.set(cacheKey, analysisPromise);
        try {
            const payload = await analysisPromise;
            setAnalysisCache(cacheKey, payload);
            return NextResponse.json(payload);
        } finally {
            analysisInFlight.delete(cacheKey);
        }
    } catch (error) {
        console.error('Error analyzing repository:', error);
        const metaphors = await generateMetaphors(MOCK_NODES);
        const nodes = mergeMetaphors(MOCK_NODES, metaphors, 'Standard code block');
        return NextResponse.json({
            nodes,
            edges: MOCK_EDGES,
            isMock: true,
            error: error instanceof Error ? error.message : 'Unknown error',
        });
    }
}
