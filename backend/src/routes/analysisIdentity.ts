import type { NextFunction, Request, Response } from 'express';
import { createAnalyzerStore } from '../analysis/analyzerStore';

/** Verified account IDs keep students sharing a classroom NAT from sharing one quota. */
export async function authenticateAnalysisRequest(req: Request, res: Response, next: NextFunction): Promise<void> {
    const authorization = req.headers.authorization;
    if (authorization === undefined) { next(); return; }
    if (!authorization.startsWith('Bearer ') || authorization.length > 8192) {
        res.status(401).json({ success: false, errors: [{ type: 'semantic', severity: 'error', line: 0, message: 'The analysis authorization header is invalid. Sign in again.' }] });
        return;
    }
    try {
        const result = await createAnalyzerStore().auth.getUser(authorization.slice(7));
        if (result.error || !result.data.user) {
            const status = (result.error?.status ?? 401) >= 500 ? 503 : 401;
            throw Object.assign(new Error(`Analysis session verification failed: ${result.error?.message ?? 'No authenticated user was returned.'}`), { statusCode: status });
        }
        res.locals.analysisUserId = result.data.user.id;
        next();
    } catch (error) { next(error); }
}
