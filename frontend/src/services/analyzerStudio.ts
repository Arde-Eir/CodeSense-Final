import { supabase } from './supabase'

export interface AnalyzerScope {
  title: string
  supportedTopics: string[]
  limitations: string[]
}

export interface AnalyzerRevisionSummary {
  id: string
  title: string
  notes: string
  created_at: string
  created_by: string
}

export interface AnalyzerStudioState {
  scope: AnalyzerScope
  enabled: boolean
  builtinGrammar: string
  activeRevisionId: string | null
  title: string
  grammar: string
  notes: string
  testSource: string
  history: AnalyzerRevisionSummary[]
}

export interface GrammarDraft {
  title: string
  grammar: string
  notes: string
  testSource: string
  expectedRevisionId: string | null
}

export interface GrammarPreview {
  checks: number
  astJson: string
}

const baseUrl = (import.meta.env.VITE_API_BASE_URL ?? import.meta.env.VITE_API_URL ?? '').trim().replace(/\/+$/, '')

function requireRecord(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('Analyzer Studio returned an invalid record.')
  return value as Record<string, unknown>
}

function requireString(value: unknown, field: string): string {
  if (typeof value !== 'string') throw new TypeError(`Analyzer Studio is missing text field ${field}.`)
  return value
}

function requireId(value: unknown): string | null {
  if (value === null) return null
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
    throw new TypeError('Analyzer Studio returned an invalid revision ID.')
  }
  return value
}

function requireStrings(value: unknown): string[] {
  if (!Array.isArray(value) || value.some(item => typeof item !== 'string')) throw new TypeError('Analyzer Studio returned an invalid topic or limitation list.')
  return value as string[]
}

/** Validate local drafts too, so damaged saved data never replaces active grammar silently. */
export function readGrammarDraft(value: unknown): GrammarDraft {
  const draft = requireRecord(value)
  return {
    title: requireString(draft.title, 'title'), grammar: requireString(draft.grammar, 'grammar'),
    notes: requireString(draft.notes, 'notes'), testSource: requireString(draft.testSource, 'testSource'),
    expectedRevisionId: requireId(draft.expectedRevisionId),
  }
}

async function studioRequest(path: string, method: string, body: string | undefined): Promise<unknown> {
  if (import.meta.env.PROD && !baseUrl) throw new Error('Analyzer Studio requires VITE_API_BASE_URL in production.')
  const session = await supabase.auth.getSession()
  if (session.error) throw new Error(`Reading your administrator session failed: ${session.error.message}`)
  if (!session.data.session) throw new Error('Sign in as an administrator to use Analyzer Studio.')
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const response = await fetch(`${baseUrl}/api/admin/analyzer${path}`, {
        method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.data.session.access_token}` },
        body, signal: AbortSignal.timeout(30_000),
      })
      const text = await response.text()
      if (!response.ok) {
        throw Object.assign(new Error(`${method} Analyzer Studio ${path || '/'} failed (HTTP ${response.status}): ${text}`), { statusCode: response.status })
      }
      return JSON.parse(text)
    } catch (error) {
      // Revision comparisons reject duplicate writes after an ambiguous transport failure.
      if (error instanceof Error && 'statusCode' in error && typeof error.statusCode === 'number' && error.statusCode < 500) throw error
      console.warn('Analyzer Studio request failed', { path, method, attempt, errorType: error instanceof Error ? error.name : typeof error })
      if (attempt === 2) throw error
    }
  }
  throw new Error('Analyzer Studio exhausted its request attempts.')
}

export async function loadAnalyzerStudio(): Promise<AnalyzerStudioState> {
  const result = requireRecord(await studioRequest('', 'GET', undefined))
  const scope = requireRecord(result.scope)
  if (typeof result.enabled !== 'boolean' || !Array.isArray(result.history)) throw new TypeError('Analyzer Studio returned invalid publishing settings or history.')
  const history = result.history.map(item => {
    const revision = requireRecord(item)
    const id = requireId(revision.id)
    if (id === null) throw new TypeError('Saved analyzer revisions must have an ID.')
    const createdAt = requireString(revision.created_at, 'created_at')
    if (!Number.isFinite(Date.parse(createdAt))) throw new TypeError('Analyzer history contains an invalid timestamp.')
    return { id, title: requireString(revision.title, 'title'), notes: requireString(revision.notes, 'notes'), created_at: createdAt, created_by: requireString(revision.created_by, 'created_by') }
  })
  return {
    scope: { title: requireString(scope.title, 'scope.title'), supportedTopics: requireStrings(scope.supportedTopics), limitations: requireStrings(scope.limitations) },
    enabled: result.enabled, builtinGrammar: requireString(result.builtinGrammar, 'builtinGrammar'),
    activeRevisionId: requireId(result.activeRevisionId), title: requireString(result.title, 'title'),
    grammar: requireString(result.grammar, 'grammar'), notes: requireString(result.notes, 'notes'),
    testSource: requireString(result.testSource, 'testSource'), history,
  }
}

export async function previewGrammar(draft: GrammarDraft): Promise<GrammarPreview> {
  const result = requireRecord(await studioRequest('/preview', 'POST', JSON.stringify({ grammar: draft.grammar, testSource: draft.testSource })))
  if (!Number.isSafeInteger(result.checks) || Number(result.checks) < 1) throw new TypeError('Analyzer Studio returned an invalid foundation-check count.')
  return { checks: Number(result.checks), astJson: requireString(result.astJson, 'astJson') }
}

export async function publishGrammar(draft: GrammarDraft): Promise<string> {
  const result = requireRecord(await studioRequest('/publish', 'POST', JSON.stringify(draft)))
  const id = requireId(result.id)
  if (id === null) throw new TypeError('Publishing did not confirm a saved revision ID. Reload the active revision.')
  return id
}

export async function restoreGrammar(revisionId: string | null, expectedRevisionId: string | null): Promise<void> {
  const result = requireRecord(await studioRequest('/restore', 'POST', JSON.stringify({ revisionId, expectedRevisionId })))
  if (requireId(result.id) !== revisionId) throw new Error('Restoring did not confirm the selected revision. Reload the active revision.')
}
