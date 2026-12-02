import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export interface AnalyzerRevision {
    id: string;
    title: string;
    grammar: string;
    notes: string;
    test_source: string;
    created_at: string;
    created_by: string;
}

export type RevisionSummary = Pick<AnalyzerRevision, 'id' | 'title' | 'notes' | 'created_at' | 'created_by'>;

export function studioError(message: string, statusCode: number): Error & { statusCode: number } {
    return Object.assign(new Error(message), { name: 'AnalyzerStudioError', statusCode });
}

export function isAnalyzerStudioEnabled(): boolean {
    const value = process.env.ANALYZER_STUDIO_ENABLED;
    if (value === undefined || value === 'false') return false;
    if (value === 'true') return true;
    throw studioError('ANALYZER_STUDIO_ENABLED must be true or false.', 503);
}

/** Retry transient Supabase failures without logging tokens or edited grammar. */
const fetchAnalyzerStore: typeof fetch = async (input, init): Promise<globalThis.Response> => {
    for (let attempt = 1; attempt <= 2; attempt++) {
        try {
            const response = await fetch(input instanceof globalThis.Request ? input.clone() : input, {
                ...init, signal: AbortSignal.timeout(5000),
            });
            if (response.status < 500 || attempt === 2) return response;
            console.warn('Analyzer store request failed', { attempt, statusCode: response.status });
            await response.body?.cancel();
        } catch (error) {
            console.warn('Analyzer store connection failed', { attempt, errorType: error instanceof Error ? error.name : typeof error });
            if (attempt === 2) throw error;
        }
    }
    throw studioError('Analyzer configuration could not reach Supabase after two attempts.', 503);
};

export function createAnalyzerStore(): SupabaseClient {
    const url = process.env.SUPABASE_URL?.trim();
    const secret = process.env.SUPABASE_SECRET_KEY?.trim();
    if (!url || !URL.canParse(url) || !secret?.startsWith('sb_secret_')) {
        throw studioError('Analyzer Studio requires backend SUPABASE_URL and an sb_secret_ SUPABASE_SECRET_KEY.', 503);
    }
    const endpoint = new URL(url);
    if (endpoint.username || endpoint.password || endpoint.search || endpoint.hash ||
        (endpoint.protocol !== 'https:' && !(endpoint.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname)))) {
        throw studioError('Analyzer Studio SUPABASE_URL must use HTTPS, except on localhost.', 503);
    }
    return createClient(url, secret, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        global: { fetch: fetchAnalyzerStore },
    });
}

export function requireRevisionId(value: unknown): string | null {
    if (value === null) return null;
    if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
        throw studioError('revisionId must be a UUID or null for the built-in revision.', 400);
    }
    return value;
}

function requireSummary(value: RevisionSummary): RevisionSummary {
    if (!value || typeof value !== 'object' || typeof value.title !== 'string' || typeof value.notes !== 'string' ||
        typeof value.created_at !== 'string' || !Number.isFinite(Date.parse(value.created_at)) ||
        typeof value.created_by !== 'string' || !requireRevisionId(value.id)) {
        throw studioError('Analyzer revision history returned a malformed record.', 502);
    }
    return value;
}

export async function readRevision(client: SupabaseClient, id: string): Promise<AnalyzerRevision> {
    const result = await client.from('analyzer_revisions').select('id,title,grammar,notes,test_source,created_at,created_by').eq('id', id).single<AnalyzerRevision>();
    if (result.error) throw studioError(`Reading analyzer revision id=${id} failed (HTTP ${result.status}, ${result.error.code}): ${result.error.message}. ${result.error.details} ${result.error.hint}`, 503);
    requireSummary(result.data);
    if (typeof result.data.grammar !== 'string' || typeof result.data.test_source !== 'string') throw studioError('Analyzer revision is missing grammar or its acceptance example.', 502);
    return result.data;
}

export async function readActiveRevision(): Promise<AnalyzerRevision | null> {
    if (!isAnalyzerStudioEnabled()) return null;
    const client = createAnalyzerStore();
    const result = await client.from('analyzer_state').select('revision_id').eq('id', true).single<{ revision_id: string | null }>();
    if (result.error) throw studioError(`Reading active analyzer revision failed (HTTP ${result.status}, ${result.error.code}): ${result.error.message}. Apply backend/grammar/analyzer_studio.sql before enabling Analyzer Studio.`, 503);
    const id = requireRevisionId(result.data?.revision_id);
    return id === null ? null : readRevision(client, id);
}

export async function readRevisionHistory(client: SupabaseClient): Promise<RevisionSummary[]> {
    const result = await client.from('analyzer_revisions').select('id,title,notes,created_at,created_by').order('created_at', { ascending: false }).limit(20).returns<RevisionSummary[]>();
    if (result.error) throw studioError(`Reading analyzer history failed (HTTP ${result.status}, ${result.error.code}): ${result.error.message}`, 503);
    if (!Array.isArray(result.data)) throw studioError('Analyzer history returned an invalid list.', 502);
    return result.data.map(requireSummary);
}
