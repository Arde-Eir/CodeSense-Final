import { Router, type NextFunction, type Request, type Response } from 'express';
import { createAnalyzerStore } from '../analysis/analyzerStore';
import { rtcIceServers } from './rtcConfiguration';

const router = Router();

/** Short-lived coturn credentials keep the relay secret out of browser builds. */
router.get('/classroom-teaching/:lessonId/ice', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
        const userId: string | undefined = res.locals.analysisUserId;
        const authorization = req.headers.authorization;
        if (!userId || !authorization) { res.status(401).json({ error: 'Sign in to connect to a classroom lesson.' }); return; }
        const lessonId = req.params.lessonId;
        if (typeof lessonId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(lessonId)) { res.status(400).json({ error: 'A valid classroom lesson ID is required.' }); return; }
        const store = createAnalyzerStore();
        const access = await store.rpc('classroom_teaching_live_access', { p_lesson_id: lessonId }).setHeader('Authorization', authorization);
        if (access.error) throw new Error(`Classroom connection authorization failed for lesson ${lessonId} (HTTP ${access.status}, ${access.error.code}): ${access.error.message}. ${access.error.details} ${access.error.hint}`);
        if (typeof access.data !== 'boolean') throw new TypeError(`Classroom connection authorization returned an invalid access result for lesson ${lessonId}.`);
        if (!access.data) { res.status(403).json({ error: 'This lesson is no longer live or your account cannot access this classroom.' }); return; }
        res.setHeader('Cache-Control', 'no-store');
        res.json({ iceServers: rtcIceServers(userId, process.env.CLASSROOM_TURN_URLS, process.env.CLASSROOM_TURN_SECRET, Math.floor(Date.now() / 1000) + 14400) });
    } catch (error) { next(error); }
});
export default router;
