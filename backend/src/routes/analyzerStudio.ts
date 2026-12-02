/**
 * Authenticated grammar authoring for the installed analyzer engine.
 * Deploy grammar/analyzer_studio.sql before setting ANALYZER_STUDIO_ENABLED=true.
 * Backend packaging must retain grammar/cpp.pegjs, the compiled grammar worker,
 * and the quickjs-emscripten WASM dependency. Edited actions never execute in Node.
 */
import { Router } from 'express';
import { ANALYZER_SCOPE, hasUnsupportedSyntax, inspectUnsupportedFeatures } from '../analysis/analyzerScope';
import { readBuiltinGrammar, requireGrammar, validateGrammar } from '../analysis/grammarRuntime';
import {
    createAnalyzerStore, isAnalyzerStudioEnabled, readActiveRevision, readRevision, readRevisionHistory,
    requireRevisionId, studioError,
} from '../analysis/analyzerStore';
import { detectFunctionOverloads } from './analyzeSupport';

const router = Router();

function requireText(value: unknown, field: string, limit: number): string {
    if (typeof value !== 'string' || !value.trim() || Buffer.byteLength(value) > limit) {
        throw studioError(`${field} must contain between 1 and ${limit} UTF-8 bytes.`, 400);
    }
    return value;
}

async function testDraft(grammar: string, source: string): Promise<Awaited<ReturnType<typeof validateGrammar>>> {
    const unsupported = inspectUnsupportedFeatures(source);
    if (hasUnsupportedSyntax(unsupported)) throw studioError(unsupported.map(item => item.message).join('\n'), 422);
    const result = await validateGrammar(grammar, source);
    const overloads = detectFunctionOverloads(result.ast);
    if (overloads.length) throw studioError(overloads.map(item => item.message).join('\n'), 422);
    return result;
}

router.get('/analyzer/scope', async (_req, res) => {
    const revision = await readActiveRevision();
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ...ANALYZER_SCOPE, activeRevisionId: revision?.id ?? null, activeTitle: revision?.title ?? 'Built-in foundations' });
});

router.use('/admin/analyzer', async (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
        const authorization = req.headers.authorization;
        if (!authorization?.startsWith('Bearer ') || authorization.length > 8192) throw studioError('Sign in as an administrator to use Analyzer Studio.', 401);
        const client = createAnalyzerStore();
        const result = await client.auth.getUser(authorization.slice(7));
        if (result.error || !result.data.user) throw studioError(`Administrator session could not be verified: ${result.error?.message ?? 'No authenticated user returned.'}`, (result.error?.status ?? 401) >= 500 ? 503 : 401);
        const profile = await client.from('users').select('is_admin,is_banned').eq('id', result.data.user.id).single<{ is_admin: boolean; is_banned: boolean | null }>();
        if (profile.error) throw studioError(`Administrator role lookup failed (HTTP ${profile.status}, ${profile.error.code}): ${profile.error.message}`, 503);
        if (profile.data?.is_admin !== true || (profile.data.is_banned !== false && profile.data.is_banned !== null)) throw studioError('Only an administrator who is not banned can change analyzer grammar.', 403);
        res.locals.analyzerAdminId = result.data.user.id;
        next();
    } catch (error) { next(error); }
});

router.get('/admin/analyzer', async (_req, res) => {
    const enabled = isAnalyzerStudioEnabled();
    const builtinGrammar = await readBuiltinGrammar();
    const revision = await readActiveRevision();
    res.json({
        scope: ANALYZER_SCOPE, enabled, builtinGrammar,
        activeRevisionId: revision?.id ?? null,
        title: revision?.title ?? 'Built-in foundations', grammar: revision?.grammar ?? builtinGrammar,
        notes: revision?.notes ?? '', testSource: revision?.test_source ?? 'int main() { int total = 2 + 3; return total; }',
        history: enabled ? await readRevisionHistory(createAnalyzerStore()) : [],
    });
});

router.post('/admin/analyzer/preview', async (req, res) => {
    const grammar = requireGrammar(req.body?.grammar);
    const source = requireText(req.body?.testSource, 'Acceptance example', 32_000);
    const result = await testDraft(grammar, source);
    res.json({ checks: result.checks, astJson: JSON.stringify(result.ast, null, 2) });
});

router.post('/admin/analyzer/publish', async (req, res) => {
    if (!isAnalyzerStudioEnabled()) throw studioError('Publishing is disabled. Apply backend/grammar/analyzer_studio.sql in Supabase and set backend ANALYZER_STUDIO_ENABLED=true.', 503);
    const grammar = requireGrammar(req.body?.grammar);
    const title = requireText(req.body?.title, 'Revision title', 120).trim();
    const source = requireText(req.body?.testSource, 'Acceptance example', 32_000);
    const notes: unknown = req.body?.notes;
    if (typeof notes !== 'string' || notes.length > 4000) throw studioError('Revision notes must be text of at most 4,000 characters.', 400);
    const expectedId = requireRevisionId(req.body?.expectedRevisionId);
    await testDraft(grammar, source);
    const result = await createAnalyzerStore().rpc('publish_analyzer_revision', {
        p_title: title, p_grammar: grammar, p_notes: notes, p_test_source: source,
        p_expected_id: expectedId, p_actor: res.locals.analyzerAdminId,
    });
    if (result.error) throw studioError(`Publishing analyzer revision failed (HTTP ${result.status}, ${result.error.code}): ${result.error.message}. Reload the active revision before retrying.`, result.error.code === '40001' ? 409 : 503);
    const id = requireRevisionId(result.data);
    if (!id) throw studioError('Publishing did not confirm a revision ID.', 502);
    res.status(201).json({ id });
});

router.post('/admin/analyzer/restore', async (req, res) => {
    if (!isAnalyzerStudioEnabled()) throw studioError('Analyzer Studio publishing is disabled.', 503);
    const id = requireRevisionId(req.body?.revisionId);
    const expectedId = requireRevisionId(req.body?.expectedRevisionId);
    const client = createAnalyzerStore();
    if (id !== null) {
        const revision = await readRevision(client, id);
        await testDraft(revision.grammar, revision.test_source);
    }
    const result = await client.rpc('restore_analyzer_revision', { p_revision_id: id, p_expected_id: expectedId, p_actor: res.locals.analyzerAdminId });
    if (result.error) throw studioError(`Restoring analyzer revision failed (HTTP ${result.status}, ${result.error.code}): ${result.error.message}. Reload before retrying.`, result.error.code === '40001' ? 409 : 503);
    res.json({ id });
});

export default router;
