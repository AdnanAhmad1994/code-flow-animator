import path from 'path';

interface FileDependency {
    from: string;
    to: string;
    type: 'import' | 'require' | 'function';
}

export function parseJavaScriptDependencies(content: string): string[] {
    const dependencies: string[] = [];

    // Match ES6 imports
    const importRegex = /import\s+(?:[\w*\s{},]*\s+from\s+)?['"]([^'"]+)['"]/g;
    let match;
    while ((match = importRegex.exec(content)) !== null) {
        dependencies.push(match[1]);
    }

    // Match require statements
    const requireRegex = /require\s*\(['"]([^'"]+)['"]\)/g;
    while ((match = requireRegex.exec(content)) !== null) {
        dependencies.push(match[1]);
    }

    // Match dynamic imports
    const dynamicImportRegex = /import\s*\(['"]([^'"]+)['"]\)/g;
    while ((match = dynamicImportRegex.exec(content)) !== null) {
        dependencies.push(match[1]);
    }

    return dependencies;
}

export function parsePythonDependencies(content: string): string[] {
    const dependencies: string[] = [];

    // Match import statements
    const importRegex = /^import\s+([\w.]+)/gm;
    let match;
    while ((match = importRegex.exec(content)) !== null) {
        dependencies.push(match[1]);
    }

    // Match from...import statements
    const fromImportRegex = /^from\s+([\w.]+)\s+import/gm;
    while ((match = fromImportRegex.exec(content)) !== null) {
        dependencies.push(match[1]);
    }

    return dependencies;
}

export function extractFunctions(content: string, language: string): string[] {
    const functions: string[] = [];

    if (language === 'javascript' || language === 'typescript') {
        // Function declarations
        const funcDeclRegex = /function\s+(\w+)\s*\(/g;
        let match;
        while ((match = funcDeclRegex.exec(content)) !== null) {
            functions.push(match[1]);
        }

        // Arrow functions and const declarations
        const arrowFuncRegex = /(?:const|let|var)\s+(\w+)\s*=\s*(?:async\s*)?\([^)]*\)\s*=>/g;
        while ((match = arrowFuncRegex.exec(content)) !== null) {
            functions.push(match[1]);
        }

        // Class methods
        const methodRegex = /(?:async\s+)?(\w+)\s*\([^)]*\)\s*{/g;
        while ((match = methodRegex.exec(content)) !== null) {
            if (!['if', 'for', 'while', 'switch', 'catch'].includes(match[1])) {
                functions.push(match[1]);
            }
        }
    } else if (language === 'python') {
        // Python functions
        const pythonFuncRegex = /def\s+(\w+)\s*\(/g;
        let match;
        while ((match = pythonFuncRegex.exec(content)) !== null) {
            functions.push(match[1]);
        }
    }

    return [...new Set(functions)]; // Remove duplicates
}

interface FileData {
    content: string;
    language: string;
}

interface BuildDependencyGraphOptions {
    includeFunctionCalls?: boolean;
}

export function buildDependencyGraph(
    files: Map<string, FileData>,
    options: BuildDependencyGraphOptions = {}
) {
    const edges: FileDependency[] = [];
    const seenEdges = new Set<string>();
    const functionMap = new Map<string, string>(); // function name -> file path
    const includeFunctionCalls = options.includeFunctionCalls ?? false;

    // First pass: build function map
    files.forEach((fileData, filePath) => {
        const functions = extractFunctions(fileData.content, fileData.language);
        functions.forEach(func => {
            functionMap.set(func, filePath);
        });
    });

    // Second pass: find dependencies
    files.forEach((fileData, filePath) => {
        let deps: string[] = [];

        if (fileData.language === 'javascript' || fileData.language === 'typescript') {
            deps = parseJavaScriptDependencies(fileData.content);
        } else if (fileData.language === 'python') {
            deps = parsePythonDependencies(fileData.content);
        }

        // Resolve dependencies to actual files
        deps.forEach(dep => {
            // Try to resolve relative imports
            const resolvedPath = resolveImportPath(dep, filePath, files);
            if (resolvedPath && files.has(resolvedPath)) {
                const edgeKey = `${filePath}->${resolvedPath}:import`;
                if (!seenEdges.has(edgeKey)) {
                    seenEdges.add(edgeKey);
                    edges.push({
                        from: filePath,
                        to: resolvedPath,
                        type: 'import',
                    });
                }
            }
        });

        if (includeFunctionCalls) {
            // Optional heuristic for inferred function-level coupling.
            const content = fileData.content;
            functionMap.forEach((targetFile, functionName) => {
                if (targetFile !== filePath && content.includes(functionName + '(')) {
                    const edgeKey = `${filePath}->${targetFile}:function`;
                    if (!seenEdges.has(edgeKey)) {
                        seenEdges.add(edgeKey);
                        edges.push({
                            from: filePath,
                            to: targetFile,
                            type: 'function',
                        });
                    }
                }
            });
        }
    });

    return edges;
}

function resolveImportPath(
    importPath: string,
    currentFile: string,
    files: Map<string, FileData>
): string | null {
    if (!importPath.startsWith('.')) {
        return null;
    }

    const currentDir = path.posix.dirname(currentFile);
    const normalizedBase = path.posix.normalize(path.posix.join(currentDir, importPath));
    const baseWithoutTrailingSlash = normalizedBase.replace(/\/$/, '');
    const extensions = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.py'];
    const candidates = new Set<string>([
        baseWithoutTrailingSlash,
        `${baseWithoutTrailingSlash}/index.ts`,
        `${baseWithoutTrailingSlash}/index.tsx`,
        `${baseWithoutTrailingSlash}/index.js`,
        `${baseWithoutTrailingSlash}/index.jsx`,
        `${baseWithoutTrailingSlash}/index.py`,
    ]);

    extensions.forEach((ext) => {
        candidates.add(`${baseWithoutTrailingSlash}${ext}`);
    });

    for (const candidate of candidates) {
        if (files.has(candidate)) {
            return candidate;
        }
    }

    return null;
}

export function detectLanguage(filePath: string): string {
    const ext = filePath.split('.').pop()?.toLowerCase();
    switch (ext) {
        case 'js':
        case 'jsx':
            return 'javascript';
        case 'ts':
        case 'tsx':
            return 'typescript';
        case 'py':
            return 'python';
        case 'java':
            return 'java';
        case 'go':
            return 'go';
        case 'rb':
            return 'ruby';
        case 'php':
            return 'php';
        default:
            return 'unknown';
    }
}
