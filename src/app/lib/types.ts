export type NodeType = 'UI' | 'Logic' | 'Data';

export interface GraphNode {
    id: string;
    name: string;
    fullPath?: string;
    type: NodeType;
    metaphor?: string;
    description?: string;
    position?: [number, number, number];
}

export interface GraphEdge {
    source: string;
    target: string;
}

export interface AnalyzeResponse {
    nodes: GraphNode[];
    edges: GraphEdge[];
    isMock: boolean;
    repoInfo?: {
        owner: string;
        repo: string;
        defaultBranch?: string;
        totalFiles: number;
        analyzedFiles?: number;
    };
    error?: string;
}
