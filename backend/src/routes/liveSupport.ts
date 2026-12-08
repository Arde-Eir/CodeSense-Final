import { Router, type NextFunction, type Request, type Response } from 'express';
import { createAnalyzerStore } from '../analysis/analyzerStore';
import { rtcIceServers } from './rtcConfiguration';

const router = Router();
interface HelpParticipants { admin_id: string; learner_id: string; status: string; expires_at: string }

/** The caller's JWT and existing session RLS restrict relay credentials to active help participants. */
router.get('/live-support/:sessionId/ice', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
        const userId: string | undefined = res.locals.analysisUserId;
        const authorization = req.headers.authorization;
        if (!userId || !authorization) { res.status(401).json({ error: 'Sign in to connect to live help.' }); return; }
        const sessionId = req.params.sessionId;
        if (typeof sessionId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sessionId)) { res.status(400).json({ error: 'A valid live-help session ID is required.' }); return; }
        const result = await createAnalyzerStore().from('support_sessions').select('admin_id,learner_id,status,expires_at')
            .eq('id', sessionId).maybeSingle<HelpParticipants>().setHeader('Authorization', authorization);
        if (result.error) throw new Error(`Authorizing live-help session ${sessionId} failed (HTTP ${result.status}, ${result.error.code}): ${result.error.message}. ${result.error.details} ${result.error.hint}`);
        const session = result.data;
        if (session !== null && (typeof session.admin_id !== 'string' || typeof session.learner_id !== 'string' || typeof session.status !== 'string' || typeof session.expires_at !== 'string' || !Number.isFinite(Date.parse(session.expires_at)))) throw new TypeError(`Live-help session ${sessionId} returned invalid participant or expiry fields.`);
        if (!session || session.status !== 'active' || Date.parse(session.expires_at) <= Date.now() || (userId !== session.admin_id && userId !== session.learner_id)) {
            res.status(403).json({ error: 'This help session is inactive, expired, or belongs to other participants.' }); return;
        }
        res.json({ iceServers: rtcIceServers(userId, process.env.CLASSROOM_TURN_URLS, process.env.CLASSROOM_TURN_SECRET, Math.floor(Date.parse(session.expires_at) / 1000)) });
    } catch (error) { next(error); }
});
export default router;
