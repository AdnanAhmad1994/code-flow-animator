export interface GitHubFile {
    path: string;
    type: string;
    size?: number;
    sha?: string;
}

export interface RepoData {
    owner: string;
    repo: string;
    defaultBranch: string;
    files: GitHubFile[];
}

const GITHUB_API_BASE = 'https://api.github.com';
const githubToken = process.env.GITHUB_TOKEN;
const REPO_CACHE_TTL_MS = 5 * 60 * 1000;
const FILE_CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_REPO_CACHE_ENTRIES = 100;
const MAX_FILE_CACHE_ENTRIES = 2000;
const GITHUB_REQUEST_TIMEOUT_MS = 10_000;

interface CacheEntry<T> {
    value: T;
    expiresAt: number;
}

const repoCache = new Map<string, CacheEntry<RepoData>>();
const fileContentCache = new Map<string, CacheEntry<string>>();

function getFromCache<T>(cache: Map<string, CacheEntry<T>>, key: string): T | null {
    const entry = cache.get(key);
    if (!entry) {
        return null;
    }
    if (entry.expiresAt <= Date.now()) {
        cache.delete(key);
        return null;
    }
    return entry.value;
}

function setInCache<T>(
    cache: Map<string, CacheEntry<T>>,
    key: string,
    value: T,
    ttlMs: number,
    maxEntries: number
) {
    cache.set(key, {
        value,
        expiresAt: Date.now() + ttlMs,
    });
    while (cache.size > maxEntries) {
        const oldestKey = cache.keys().next().value;
        if (!oldestKey) {
            break;
        }
        cache.delete(oldestKey);
    }
}

function getGitHubHeaders(): HeadersInit {
    const headers: HeadersInit = {
        Accept: 'application/vnd.github+json',
    };
    if (githubToken) {
        headers.Authorization = `Bearer ${githubToken}`;
    }
    return headers;
}

function parseGitHubRepoUrl(repoUrl: string): { owner: string; repo: string } {
    const parsed = new URL(repoUrl);
    if (parsed.hostname !== 'github.com') {
        throw new Error('Only github.com URLs are supported.');
    }

    const segments = parsed.pathname.split('/').filter(Boolean);
    if (segments.length < 2) {
        throw new Error('Repository URL must include owner and repo.');
    }

    const owner = segments[0];
    const repo = segments[1].replace(/\.git$/, '');
    return { owner, repo };
}

export async function fetchGitHubRepo(repoUrl: string): Promise<RepoData | null> {
    try {
        const normalizedKey = repoUrl.trim().toLowerCase().replace(/\/$/, '');
        const cachedRepo = getFromCache(repoCache, normalizedKey);
        if (cachedRepo) {
            return cachedRepo;
        }

        const { owner, repo } = parseGitHubRepoUrl(repoUrl);
        const repoResponse = await fetch(`${GITHUB_API_BASE}/repos/${owner}/${repo}`, {
            headers: getGitHubHeaders(),
            signal: AbortSignal.timeout(GITHUB_REQUEST_TIMEOUT_MS),
        });
        if (!repoResponse.ok) {
            throw new Error(`Failed to load repository metadata: ${repoResponse.statusText}`);
        }
        const repoMeta = await repoResponse.json() as { default_branch?: string };
        const defaultBranch = repoMeta.default_branch ?? 'main';

        const treeUrl = `${GITHUB_API_BASE}/repos/${owner}/${repo}/git/trees/${defaultBranch}?recursive=1`;
        const treeResponse = await fetch(treeUrl, {
            headers: getGitHubHeaders(),
            signal: AbortSignal.timeout(GITHUB_REQUEST_TIMEOUT_MS),
        });
        if (!treeResponse.ok) {
            throw new Error(`Failed to fetch repository tree: ${treeResponse.statusText}`);
        }
        const treeData = await treeResponse.json() as { tree?: GitHubFile[] };

        const repoData: RepoData = {
            owner,
            repo,
            defaultBranch,
            files: treeData.tree ?? [],
        };
        setInCache(repoCache, normalizedKey, repoData, REPO_CACHE_TTL_MS, MAX_REPO_CACHE_ENTRIES);
        return repoData;
    } catch (error) {
        console.error('GitHub fetch error:', error);
        return null;
    }
}

interface GitHubFileContentResponse {
    content?: string;
    encoding?: string;
}

export async function fetchGitHubFileContent(
    repoData: RepoData,
    filePath: string
): Promise<string | null> {
    try {
        const cacheKey = `${repoData.owner}/${repoData.repo}@${repoData.defaultBranch}:${filePath}`;
        const cachedContent = getFromCache(fileContentCache, cacheKey);
        if (cachedContent !== null) {
            return cachedContent;
        }

        const encodedPath = filePath
            .split('/')
            .map((segment) => encodeURIComponent(segment))
            .join('/');
        const url = `${GITHUB_API_BASE}/repos/${repoData.owner}/${repoData.repo}/contents/${encodedPath}?ref=${encodeURIComponent(repoData.defaultBranch)}`;

        const response = await fetch(url, {
            headers: getGitHubHeaders(),
            signal: AbortSignal.timeout(GITHUB_REQUEST_TIMEOUT_MS),
        });
        if (!response.ok) {
            return null;
        }

        const data = await response.json() as GitHubFileContentResponse;
        if (!data.content || data.encoding !== 'base64') {
            return null;
        }

        const decodedContent = Buffer.from(data.content, 'base64').toString('utf-8');
        setInCache(fileContentCache, cacheKey, decodedContent, FILE_CACHE_TTL_MS, MAX_FILE_CACHE_ENTRIES);
        return decodedContent;
    } catch (error) {
        console.error(`Failed to fetch content for ${filePath}:`, error);
        return null;
    }
}

export function categorizeFiles(files: GitHubFile[]) {
    const codeFiles = files.filter(f =>
        f.type === 'blob' &&
        /\.(js|ts|jsx|tsx|py|java|go|rb|php|vue|svelte|c|cpp|cs|rs)$/.test(f.path)
    );

    // Group by folder structure
    const filesByFolder = new Map<string, GitHubFile[]>();

    codeFiles.forEach(file => {
        const folder = file.path.includes('/')
            ? file.path.split('/').slice(0, -1).join('/')
            : 'root';

        if (!filesByFolder.has(folder)) {
            filesByFolder.set(folder, []);
        }
        filesByFolder.get(folder)!.push(file);
    });

    return {
        codeFiles,
        filesByFolder,
        totalFiles: files.length,
        totalCodeFiles: codeFiles.length,
    };
}

export function detectFileType(filePath: string): 'UI' | 'Logic' | 'Data' {
    const path = filePath.toLowerCase();

    // UI patterns
    if (path.includes('component') ||
        path.includes('view') ||
        path.includes('page') ||
        path.match(/\.(jsx|tsx|vue|svelte)$/)) {
        return 'UI';
    }

    // Data patterns
    if (path.includes('model') ||
        path.includes('schema') ||
        path.includes('database') ||
        path.includes('repository') ||
        path.includes('dao')) {
        return 'Data';
    }

    // Default to Logic
    return 'Logic';
}
