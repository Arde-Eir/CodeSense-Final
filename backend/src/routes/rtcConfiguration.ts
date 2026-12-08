import { createHmac } from 'node:crypto';

interface IceServer { urls: string[]; username?: string; credential?: string }

/** Issue expiring coturn credentials without exposing the relay's shared secret. */
export function rtcIceServers(userId: string, relayUrlsValue: string | undefined, relaySecret: string | undefined, expiresAt: number): IceServer[] {
    const servers: IceServer[] = [{ urls: ['stun:stun.l.google.com:19302'] }];
    const relayUrls = relayUrlsValue?.split(',').map(value => value.trim()).filter(Boolean);
    if (relayUrls?.length || relaySecret) {
        if (!relayUrls?.length || !relaySecret || relayUrls.some(value => !/^turns?:/.test(value))) throw new Error('Configure both CLASSROOM_TURN_URLS (turn:/turns: URLs) and CLASSROOM_TURN_SECRET for the self-hosted video relay.');
        const username = `${expiresAt}:${userId}`;
        servers.push({ urls: relayUrls, username, credential: createHmac('sha1', relaySecret).update(username).digest('base64') });
    }
    return servers;
}
