import type { AnalysisResult, CFG, ControlFlowNode, GraphEdge } from '@/types';
import { findPreprocessorDependencyErrors } from './PreprocessorDependencies';
import { supabase } from './supabase';

const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL ??
  import.meta.env.VITE_API_URL ??
  ''
).trim().replace(/\/+$/, '');
const TIMEOUT_MS = 45_000;
const IS_PROD = import.meta.env.PROD;
const ANALYZE_URL = API_BASE_URL
  ? `${API_BASE_URL}/api/analyze`
  : '/api/analyze';

interface AnalyzeCodeOptions {
  currentLevel?: number;
  hintsUsed?: number;
}

// Cancel any in-flight request when a new one is submitted
let _activeController: AbortController | null = null;

export function cancelAnalysis(): void {
  _activeController?.abort();
}

export const analyzeCode = async (
  sourceCode: string,
  options: AnalyzeCodeOptions | number = {}
): Promise<AnalysisResult> => {
  const { currentLevel, hintsUsed = 0 } =
    typeof options === 'number' ? { currentLevel: options, hintsUsed: 0 } : options;

  if (IS_PROD && !API_BASE_URL) {
    throw new Error('Missing VITE_API_BASE_URL in production build');
  }
  if (_activeController) {
    _activeController.abort();
  }

  const controller = new AbortController();
  _activeController = controller;

  const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const session = await supabase.auth.getSession();
    if (session.error) throw new Error(`Analysis could not read your sign-in session: ${session.error.message}`);
    const headers: Record<string, string> = {
      'Content-Type': 'application/json', 'X-Tunnel-Skip-AntiPhishing-Page': 'true',
    };
    if (session.data.session) headers.Authorization = `Bearer ${session.data.session.access_token}`;
    let response: Response | null = null;
    for (let attempt = 1; attempt <= 3; attempt++) {
      response = await fetch(ANALYZE_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify({ sourceCode, hintsUsed, currentLevel }),
      signal: controller.signal,
    });
      const retrySeconds = Number(response.headers.get('Retry-After'));
      if (![429, 503].includes(response.status) || attempt === 3 || !Number.isFinite(retrySeconds) || retrySeconds <= 0 || retrySeconds > 5) break;
      console.warn('Analysis service is busy; retrying', { attempt, status: response.status, retrySeconds });
      await response.body?.cancel();
      await waitForAnalysisRetry((retrySeconds * 1000) + Math.random() * 400, controller.signal);
    }
    if (response === null) throw new Error('The analysis request did not return a response.');

    if (!response.ok) {
      const body = await response.text();
      throw new Error(`POST ${ANALYZE_URL} failed (HTTP ${response.status}): ${body || response.statusText}`);
    }

    const result: AnalysisResult = await response.json();
    if (!result || typeof result.success !== 'boolean' || !Array.isArray(result.errors)
      || !Array.isArray(result.tokens) || !result.cfg || !Array.isArray(result.cfg.nodes)
      || !Array.isArray(result.cfg.edges)) {
      throw new TypeError(`POST ${ANALYZE_URL} returned an invalid analysis response (HTTP ${response.status}).`);
    }
    return normalizeAnalysisResult(sourceCode, result);
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Analysis timed out or was cancelled');
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
    if (_activeController === controller) {
      _activeController = null;
    }
  }
};

function waitForAnalysisRetry(milliseconds: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(new DOMException('Analysis cancelled', 'AbortError')); return; }
    const abort = (): void => { clearTimeout(timer); reject(new DOMException('Analysis cancelled', 'AbortError')); };
    const timer = setTimeout(() => { signal.removeEventListener('abort', abort); resolve(); }, milliseconds);
    signal.addEventListener('abort', abort, { once: true });
  });
}

function normalizeAnalysisResult(
  sourceCode: string,
  result: AnalysisResult,
): AnalysisResult {
  return addFunctionCallConnectorEdges(
    enforceStrictPreprocessorDependencies(sourceCode, result),
  );
}

function enforceStrictPreprocessorDependencies(
  sourceCode: string,
  result: AnalysisResult,
): AnalysisResult {
  const errors = findPreprocessorDependencyErrors(sourceCode);

  if (errors.length === 0) return result;

  return {
    ...result,
    success: false,
    errors: [...(result.errors ?? []), ...errors],
    safetyChecks: [],
    cfg: { nodes: [], edges: [] },
    gamification: result.gamification
      ? { ...result.gamification, xpEarned: 0, qualityBonus: 0 }
      : result.gamification,
    explanations: [
      '❌ **Status:** Strict Dependency Check Failed.',
      ...errors.map(error => `🔗 ${error.message}`),
      ...(result.explanations ?? []).filter(entry => !entry.includes('Analysis Successful')),
    ],
  };
}

function extractFunctionDefinitionName(node: ControlFlowNode): string | null {
  const label = String(node.label ?? '').trim();
  const fromLabel = label.match(/^Function:\s*([A-Za-z_][A-Za-z0-9_:]*)\b/i)?.[1];
  if (fromLabel) return fromLabel;

  const code = String(node.code ?? '').trim();
  return code.match(/^(?:[\w:<>~*&\s]+)\s+([A-Za-z_][A-Za-z0-9_:]*)\s*\(/)?.[1] ?? null;
}

function extractFunctionCallName(node: ControlFlowNode): string | null {
  const label = String(node.label ?? '').trim();
  const fromLabel = label.match(/^Call:\s*([A-Za-z_][A-Za-z0-9_:]*)\b/i)?.[1];
  if (fromLabel) return fromLabel;

  const code = String(node.code ?? '').trim();
  return code.match(/^([A-Za-z_][A-Za-z0-9_:]*)\s*\(/)?.[1] ?? null;
}

function addFunctionCallConnectorEdges(result: AnalysisResult): AnalysisResult {
  const cfg = result.cfg;
  if (!cfg?.nodes?.length || !cfg?.edges) return result;

  const functionEntries = new Map<string, ControlFlowNode>();
  cfg.nodes.forEach(node => {
    if (node.type !== 'predefined') return;
    const name = extractFunctionDefinitionName(node);
    if (name && name !== 'main') functionEntries.set(name, node);
  });

  if (functionEntries.size === 0) return result;

  const existingEdges = new Set(cfg.edges.map(edge => `${edge.from}->${edge.to}`));
  const connectorEdges: GraphEdge[] = [];

  cfg.nodes.forEach(node => {
    if (node.type !== 'predefined') return;
    const callName = extractFunctionCallName(node);
    const functionEntry = callName ? functionEntries.get(callName) : undefined;
    if (!functionEntry || functionEntry.id === node.id) return;

    const key = `${node.id}->${functionEntry.id}`;
    if (existingEdges.has(key)) return;

    existingEdges.add(key);
    connectorEdges.push({
      from: node.id,
      to: functionEntry.id,
      label: 'calls',
    });
  });

  if (connectorEdges.length === 0) return result;

  const nextCfg: CFG = {
    ...cfg,
    edges: [...cfg.edges, ...connectorEdges],
  };

  return {
    ...result,
    cfg: nextCfg,
  };
}
