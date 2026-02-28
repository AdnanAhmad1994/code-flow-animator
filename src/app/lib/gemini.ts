import { GoogleGenerativeAI } from '@google/generative-ai';

const apiKey = process.env.GEMINI_API_KEY;

if (!apiKey) {
    console.warn('GEMINI_API_KEY is not set in environment variables.');
}

const genAI = new GoogleGenerativeAI(apiKey || 'mock-key');

export const model = genAI.getGenerativeModel({ model: 'gemini-1.5-pro' });

export interface MetaphorResult {
    id: string;
    metaphor: string;
    description?: string;
}

function fallbackMetaphors(nodes: { id: string; name: string; type: string }[], description: string): MetaphorResult[] {
    return nodes.map((node) => ({
        id: node.id,
        metaphor: 'Standard Room',
        description,
    }));
}

function parseMetaphorJson(text: string): MetaphorResult[] {
    const jsonStr = text.replace(/```json|```/g, '').trim();
    const parsed = JSON.parse(jsonStr) as unknown;
    if (!Array.isArray(parsed)) {
        return [];
    }

    return parsed
        .map((item) => {
            if (!item || typeof item !== 'object') {
                return null;
            }
            const record = item as Record<string, unknown>;
            const id = typeof record.id === 'string' ? record.id : '';
            const metaphor = typeof record.metaphor === 'string' ? record.metaphor : '';
            const description = typeof record.description === 'string' ? record.description : undefined;
            if (!id || !metaphor) {
                return null;
            }
            return { id, metaphor, description };
        })
        .filter((item): item is MetaphorResult => item !== null);
}

export async function generateMetaphors(nodes: { id: string; name: string; type: string }[]): Promise<MetaphorResult[]> {
    if (!apiKey) {
        return fallbackMetaphors(nodes, 'AI Unavailable');
    }

    const prompt = `
    You are a creative architect for a "Code City". 
    For each of the following code components, assign a specific visual metaphor (Room Type) and a visual style description (Decoration).
    
    Components:
    ${JSON.stringify(nodes, null, 2)}
    
    Return ONLY a JSON array with objects containing: { "id": "...", "metaphor": "...", "description": "..." }
  `;

    try {
        console.log('Sending request to Gemini...');
        const result = await model.generateContent(prompt);
        const response = await result.response;
        const text = response.text();
        console.log('Gemini Response:', text.substring(0, 50) + '...');

        const parsed = parseMetaphorJson(text);
        if (parsed.length === 0) {
            return fallbackMetaphors(nodes, 'AI Response Invalid');
        }
        return parsed;
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        console.error('Gemini API Error:', message);
        return fallbackMetaphors(nodes, 'AI Unavailable');
    }
}
