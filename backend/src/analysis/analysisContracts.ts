import type { AnalysisError, AnalysisResult } from '../types';

export interface AnalysisRequest {
    sourceCode: string;
    hintsUsed: number;
    currentLevel: number;
    grammar: string | null;
}
export interface AnalysisResponse {
    statusCode: number;
    body: AnalysisResult & { warnings?: AnalysisError[]; logs?: Array<{ message: string; severity: string }> };
}

export function analysisFailure(message: string): AnalysisResponse['body'] {
    return {
        success: false, tokens: [], ast: null, errors: [{ type: 'semantic', severity: 'error', message, line: 0 }],
        warnings: [], safetyChecks: [], cfg: { nodes: [], edges: [] }, cognitiveComplexity: 0,
        explanations: [message], symbolicExecution: [],
    };
}
