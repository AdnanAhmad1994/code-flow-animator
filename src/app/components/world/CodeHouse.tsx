'use client';
import { Room } from './Room';
import { Packet } from './Packet';
import { ConnectionLine } from './ConnectionLine';
import { GraphEdge as Edge, GraphNode as Node } from '@/app/lib/types';

interface CodeHouseProps {
    nodes: Node[];
    edges: Edge[];
}

// Helper to calculate positions in hierarchical flow (top-to-bottom, left-to-right)
const calculatePosition = (index: number): [number, number, number] => {
    // Vertical flow layout like roadmap.sh
    const verticalSpacing = 3.5;
    const horizontalSpacing = 5;

    // Simple vertical stack for now
    const y = -index * verticalSpacing;
    const x = (index % 2) * horizontalSpacing - horizontalSpacing / 2; // Alternate left/right

    return [x, y, 0];
};

// Define a simple path based on edges for the packet
const getPathFromEdges = (nodes: Node[], edges: Edge[]) => {
    if (nodes.length === 0) return [];

    const nodeMap = new Map(nodes.map((node, index) => [
        node.id,
        node.position || calculatePosition(index)
    ]));
    const outgoing = new Map<string, string[]>();

    edges.forEach((edge) => {
        if (!outgoing.has(edge.source)) {
            outgoing.set(edge.source, []);
        }
        outgoing.get(edge.source)?.push(edge.target);
    });

    // Deterministic walk: always choose lexicographically smallest unvisited next node.
    const startId = [...nodeMap.keys()].sort((a, b) => a.localeCompare(b))[0];
    if (!startId) return [];

    const pathIds: string[] = [startId];
    const visited = new Set<string>([startId]);
    let current = startId;

    while (pathIds.length < nodes.length) {
        const candidates = (outgoing.get(current) ?? [])
            .filter((candidate) => !visited.has(candidate))
            .sort((a, b) => a.localeCompare(b));
        if (candidates.length === 0) {
            break;
        }
        const next = candidates[0];
        pathIds.push(next);
        visited.add(next);
        current = next;
    }

    const path = pathIds
        .map((id) => nodeMap.get(id))
        .filter((position): position is [number, number, number] => Array.isArray(position));

    if (path.length > 1) {
        return path;
    }

    return nodes
        .slice(0, Math.min(3, nodes.length))
        .map((node, index) => node.position || calculatePosition(index));
};

export function CodeHouse({ nodes, edges }: CodeHouseProps) {
    // Fallback to mock positions if not calculated
    const nodesWithPositions = nodes.map((node, i) => ({
        ...node,
        position: node.position || calculatePosition(i)
    }));

    const path = getPathFromEdges(nodesWithPositions, edges);

    // Create a map for quick node lookup
    const nodeMap = new Map(nodesWithPositions.map(n => [n.id, n]));

    // Get color for edge based on node types
    const getEdgeColor = (edge: Edge) => {
        const sourceNode = nodeMap.get(edge.source);
        if (!sourceNode) return '#666';
        const colorMap: Record<string, string> = {
            UI: '#3b82f6',
            Logic: '#10b981',
            Data: '#f59e0b',
        };
        return colorMap[sourceNode.type] || '#666';
    };

    return (
        <group>
            {/* Render connection lines first (behind nodes) */}
            {edges.map((edge, i) => {
                const sourceNode = nodeMap.get(edge.source);
                const targetNode = nodeMap.get(edge.target);
                if (!sourceNode?.position || !targetNode?.position) return null;

                return (
                    <ConnectionLine
                        key={`edge-${i}`}
                        start={sourceNode.position}
                        end={targetNode.position}
                        color={getEdgeColor(edge)}
                    />
                );
            })}

            {/* Render nodes */}
            {nodesWithPositions.map((node) => (
                <Room
                    key={node.id}
                    name={node.name}
                    type={node.type}
                    position={node.position}
                />
            ))}

            {/* Visualize the Data Flow with animated packets */}
            {path.length > 1 && <Packet path={path} speed={1.5} />}
        </group>
    );
}
