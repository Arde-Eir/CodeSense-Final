import { Router } from 'express';
import { readActiveRevision } from '../analysis/analyzerStore';
import { analysisFailure } from '../analysis/analysisContracts';
import { AnalysisWorkers } from '../analysis/analysisWorkers';
import { readPositiveIntegerEnvironment } from '../config';

const router = Router();
const workers = new AnalysisWorkers({
    concurrent: readPositiveIntegerEnvironment('ANALYSIS_MAX_CONCURRENT', 2),
    queued: readPositiveIntegerEnvironment('ANALYSIS_MAX_QUEUED', 48),
    timeoutMs: readPositiveIntegerEnvironment('ANALYSIS_TIMEOUT_MS', 10_000),
    queueTimeoutMs: readPositiveIntegerEnvironment('ANALYSIS_QUEUE_TIMEOUT_MS', 15_000),
});

/** Keep parsing and all CPU-heavy analysis off the HTTP event loop. */
router.post('/analyze', async (req, res, next) => {
    const sourceCode: unknown = req.body?.sourceCode;
    if (typeof sourceCode !== 'string' || !sourceCode.trim()) return res.status(400).json(analysisFailure('No source code provided.'));
    if (Buffer.byteLength(sourceCode) > 32_000) return res.status(413).json(analysisFailure('Programs must be at most 32,000 UTF-8 bytes. Split this example into smaller functions or submissions.'));
    const hintsUsed: unknown = req.body?.hintsUsed === undefined ? 0 : req.body.hintsUsed;
    if (typeof hintsUsed !== 'number' || !Number.isSafeInteger(hintsUsed) || hintsUsed < 0) return res.status(400).json(analysisFailure('hintsUsed must be a nonnegative safe integer.'));
    const currentLevel = typeof req.body.currentLevel === 'number' ? req.body.currentLevel : 1;
    const controller = new AbortController();
    const disconnect = (): void => { if (!res.writableEnded) controller.abort(); };
    res.once('close', disconnect);
    try {
        const revision = await readActiveRevision();
        res.setHeader('X-Analyzer-Revision', revision?.id ?? 'builtin');
        const result = await workers.run({ sourceCode, hintsUsed, currentLevel, grammar: revision?.grammar ?? null }, controller.signal);
        if (!res.destroyed) res.status(result.statusCode).json(result.body);
    } catch (error) {
        if (!res.destroyed) {
            if (error instanceof Error && 'statusCode' in error && error.statusCode === 503) res.setHeader('Retry-After', '2');
            next(error);
        }
    } finally { res.removeListener('close', disconnect); }
});

export default router;
