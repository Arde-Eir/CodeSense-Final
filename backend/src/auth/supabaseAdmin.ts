import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export interface AuthServiceConfiguration { url: string; secret: string }

export function readAuthServiceConfiguration(): AuthServiceConfiguration {
    const url = process.env.SUPABASE_URL?.trim();
    const secret = process.env.SUPABASE_SECRET_KEY?.trim();
    if (!url || !URL.canParse(url) || !secret?.startsWith('sb_secret_')) {
        throw Object.assign(new Error('Account recovery requires backend SUPABASE_URL and an sb_secret_ SUPABASE_SECRET_KEY. Contact an administrator.'), { statusCode: 503 });
    }
    const endpoint = new URL(url);
    if (endpoint.username || endpoint.password || endpoint.search || endpoint.hash ||
        (endpoint.protocol !== 'https:' && !(endpoint.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname)))) {
        throw Object.assign(new Error('Account recovery SUPABASE_URL must use HTTPS outside localhost.'), { statusCode: 503 });
    }
    return { url, secret };
}

/** Credentials and recovery links are never included in transport logs. */
const fetchAuthService: typeof fetch = async (input, init): Promise<globalThis.Response> => {
    for (let attempt = 1; attempt <= 2; attempt++) {
        try {
            const response = await fetch(input instanceof globalThis.Request ? input.clone() : input, { ...init, signal: AbortSignal.timeout(8000) });
            if (response.status < 500 || attempt === 2) return response;
            console.warn('Account recovery upstream failed', { attempt, statusCode: response.status });
            await response.body?.cancel();
        } catch (error) {
            console.warn('Account recovery connection failed', { attempt, errorType: error instanceof Error ? error.name : typeof error });
            if (attempt === 2) throw error;
        }
    }
    throw new Error('Account recovery could not reach Supabase after two attempts.');
};

export function createAuthServiceClient(configuration: AuthServiceConfiguration): SupabaseClient {
    return createClient(configuration.url, configuration.secret, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        global: { fetch: fetchAuthService },
    });
}
