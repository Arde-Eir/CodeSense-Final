import { createHmac } from 'node:crypto';
import { Router, json, type NextFunction, type Request, type Response } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createAuthServiceClient, readAuthServiceConfiguration } from '../auth/supabaseAdmin';

interface RecoverySubmission { requestId: string; playerName: string; email: string }
interface RecoveryReview { requestId: string; note: string; identityVerified: boolean }
interface RecoveryProfile { is_admin: boolean; is_banned: boolean | null }
const router = Router();

function recoveryError(message: string, statusCode: number): Error & { statusCode: number } {
    return Object.assign(new Error(message), { name: 'PasswordRecoveryError', statusCode });
}

function requireRequestId(value: string): string {
    if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) throw recoveryError('A valid recovery request ID is required.', 400);
    return value;
}

function requireReview(body: Partial<RecoveryReview> | null | undefined): RecoveryReview {
    if (!body || typeof body.note !== 'string' || body.note.trim().length < 20 || body.note.trim().length > 500) throw recoveryError('Enter a review note of 20–500 characters.', 400);
    return { requestId: requireRequestId(body.requestId as string), note: body.note.trim(), identityVerified: body.identityVerified === true };
}

function requireResetDestination(): URL {
    const configured = process.env.PASSWORD_RECOVERY_REDIRECT_URL?.trim();
    if (!configured || !URL.canParse(configured)) throw recoveryError('Set backend PASSWORD_RECOVERY_REDIRECT_URL to the frontend /reset-password HTTPS URL.', 503);
    const destination = new URL(configured);
    if (destination.username || destination.password || destination.search || destination.hash || destination.pathname !== '/reset-password' ||
        (destination.protocol !== 'https:' && !(destination.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(destination.hostname)))) {
        throw recoveryError('PASSWORD_RECOVERY_REDIRECT_URL must be the trusted /reset-password URL, using HTTPS outside localhost.', 503);
    }
    return destination;
}

async function requireRecoveryAdmin(client: SupabaseClient, request: Request): Promise<string> {
    const authorization = request.headers.authorization;
    if (!authorization?.startsWith('Bearer ') || authorization.length > 8192) throw recoveryError('Sign in as an administrator to review password recovery.', 401);
    const session = await client.auth.getUser(authorization.slice(7));
    if (session.error || !session.data.user) throw recoveryError('Your administrator session could not be verified. Sign in again.', session.error?.status && session.error.status >= 500 ? 503 : 401);
    const profile = await client.from('users').select('is_admin,is_banned').eq('id', session.data.user.id).single<RecoveryProfile>();
    if (profile.error) throw recoveryError(`Administrator lookup failed (HTTP ${profile.status}, ${profile.error.code}): ${profile.error.message}`, 503);
    if (profile.data?.is_admin !== true || (profile.data.is_banned !== false && profile.data.is_banned !== null)) throw recoveryError('Only an active administrator can review password recovery.', 403);
    return session.data.user.id;
}

function requireRpcSuccess(operation: string, result: { error: { code: string; message: string } | null; status: number }): void {
    if (result.error) {
        const setup = ['PGRST202', '42P01', '42883'].includes(result.error.code) ? ' Apply backend/database/password_recovery_requests.sql first.' : '';
        throw recoveryError(`${operation} failed (HTTP ${result.status}, ${result.error.code}): ${result.error.message}.${setup}`, result.error.code === '42501' ? 403 : result.error.code === '22023' ? 409 : 503);
    }
}

router.use(['/auth/recovery-request', '/admin/password-recovery'], (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
});

router.post('/auth/recovery-request', json({ limit: '4kb' }), async (req: Request<Record<string, never>, object, Partial<RecoverySubmission> | null>, res): Promise<void> => {
    const body = req.body;
    if (!body || typeof body.playerName !== 'string' || body.playerName.trim().length < 3 || body.playerName.trim().length > 50 ||
        typeof body.email !== 'string' || body.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email)) throw recoveryError('Enter your player name and registered email address.', 400);
    const requestId = requireRequestId(body.requestId as string);
    if (!req.ip) throw recoveryError('The recovery service could not determine the request address.', 503);
    const configuration = readAuthServiceConfiguration();
    const client = createAuthServiceClient(configuration);
    try {
        const result = await client.rpc('submit_password_recovery_request', {
            p_request_id: requestId, p_player_name: body.playerName.trim(), p_email: body.email.trim(),
            p_ip_bucket: `ip:${createHmac('sha256', configuration.secret).update(req.ip).digest('hex')}`,
            p_account_bucket: `account:${createHmac('sha256', configuration.secret).update(body.playerName.trim().toLowerCase()).digest('hex')}`,
        });
        requireRpcSuccess('Submitting the administrator recovery request', result);
        // Identical for missing accounts, duplicates, throttled requests and newly queued requests.
        res.status(202).json({ requestId });
    } finally { await client.auth.dispose(); }
});

router.post('/admin/password-recovery/issue-link', json({ limit: '4kb' }), async (req: Request<Record<string, never>, object, Partial<RecoveryReview> | null>, res): Promise<void> => {
    const body = requireReview(req.body);
    if (!body.identityVerified) throw recoveryError('Verify the account owner through a trusted existing contact channel before issuing a reset link.', 400);
    const destination = requireResetDestination();
    const client = createAuthServiceClient(readAuthServiceConfiguration());
    try {
        const actor = await requireRecoveryAdmin(client, req);
        const approval = await client.rpc('approve_password_recovery_request', { p_request_id: body.requestId, p_actor: actor, p_note: body.note });
        requireRpcSuccess('Approving password recovery', approval);
        const userId = requireRequestId(approval.data as string);
        const account = await client.auth.admin.getUserById(userId);
        if (account.error || typeof account.data.user?.email !== 'string') throw recoveryError('Approval was recorded, but the registered Auth email could not be resolved. Refresh and retry link generation.', 503);
        const generated = await client.auth.admin.generateLink({ type: 'recovery', email: account.data.user.email, options: { redirectTo: destination.href } });
        if (generated.error) throw recoveryError(`Approval was recorded, but reset link generation failed (HTTP ${generated.error.status ?? 503}, ${generated.error.code ?? generated.error.name}). Refresh and retry.`, 503);
        const token = generated.data.properties?.hashed_token;
        if (generated.data.user?.id !== userId || typeof token !== 'string' || !/^[a-f0-9]{40,128}$/i.test(token)) throw recoveryError('Supabase returned an invalid recovery token or a different account. No link was provided; contact the maintainer.', 502);
        // Fragments are excluded from frontend HTTP requests and server access logs.
        destination.hash = new URLSearchParams({ token_hash: token, type: 'recovery' }).toString();
        res.json({ link: destination.href });
    } finally { await client.auth.dispose(); }
});

router.post('/admin/password-recovery/reject', json({ limit: '4kb' }), async (req: Request<Record<string, never>, object, Partial<RecoveryReview> | null>, res): Promise<void> => {
    const body = requireReview(req.body);
    const client = createAuthServiceClient(readAuthServiceConfiguration());
    try {
        const actor = await requireRecoveryAdmin(client, req);
        const result = await client.rpc('reject_password_recovery_request', { p_request_id: body.requestId, p_actor: actor, p_note: body.note });
        requireRpcSuccess('Rejecting password recovery', result);
        res.json({ requestId: body.requestId });
    } finally { await client.auth.dispose(); }
});

router.use((error: Error & { statusCode?: number; type?: string }, req: Request, res: Response, next: NextFunction): void => {
    if (!req.path.startsWith('/auth/recovery-request') && !req.path.startsWith('/admin/password-recovery')) { next(error); return; }
    const statusCode = error.type === 'entity.too.large' ? 413 : error.type === 'entity.parse.failed' ? 400 : error.statusCode ?? 503;
    console.warn('Account recovery operation failed', { path: req.path, statusCode, errorType: error.name });
    res.setHeader('Cache-Control', 'no-store');
    res.status(statusCode).json({ error: error.type === 'entity.too.large' ? 'The recovery request exceeds 4 KB.' : error.type === 'entity.parse.failed' ? 'The recovery request must be valid JSON.' : error.message });
});

export default router;
