import { supabase } from './supabase'

export async function readRtcConfiguration(endpoint: string): Promise<RTCConfiguration> {
  const session = await supabase.auth.getSession()
  if (session.error || !session.data.session) throw new Error(`Sign in before watching live video: ${session.error?.message ?? 'No active session.'}`)
  const base = (import.meta.env.VITE_API_BASE_URL ?? import.meta.env.VITE_API_URL ?? '').trim().replace(/\/+$/, '')
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const response = await fetch(`${base}${endpoint}`, { headers: { Authorization: `Bearer ${session.data.session.access_token}` }, signal: AbortSignal.timeout(15000) })
      if (!response.ok) {
        const body = await response.text()
        if (response.status === 404) throw Object.assign(new Error(`The live video connection endpoint is missing on ${base || window.location.origin} (HTTP 404, endpoint ${endpoint}). Restart the local backend or deploy the updated backend, then retry.`, { cause: new Error(body) }), { status: response.status })
        throw Object.assign(new Error(`Live video connection configuration failed (HTTP ${response.status}): ${body}`), { status: response.status })
      }
      const result: unknown = await response.json()
      if (!result || typeof result !== 'object' || !('iceServers' in result) || !Array.isArray(result.iceServers)) throw new TypeError('The live video connection service returned invalid ICE servers.')
      const iceServers: RTCIceServer[] = result.iceServers.map((value: unknown): RTCIceServer => {
        if (!value || typeof value !== 'object' || !('urls' in value) || !Array.isArray(value.urls) || !value.urls.every((url: unknown) => typeof url === 'string' && /^(stun|turn|turns):/.test(url))) throw new TypeError('The live video relay URLs are invalid.')
        const server: RTCIceServer = { urls: value.urls as string[] }
        if ('username' in value) { if (typeof value.username !== 'string') throw new TypeError('The live video relay username is invalid.'); server.username = value.username }
        if ('credential' in value) { if (typeof value.credential !== 'string') throw new TypeError('The live video relay credential is invalid.'); server.credential = value.credential }
        return server
      })
      return { iceServers }
    } catch (error) {
      console.warn('Live video connection configuration failed', { endpoint, attempt, error })
      if (attempt === 2 || (error instanceof Error && 'status' in error && typeof error.status === 'number' && error.status < 500)) throw error
    }
  }
  throw new Error(`Live video connection configuration exhausted its attempts for endpoint ${endpoint}.`)
}
