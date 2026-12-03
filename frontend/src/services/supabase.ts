import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in .env')
}

/** Preserves signup server errors that auth-js otherwise reduces to an empty object. */
async function fetchWithSignupDiagnostics(input: RequestInfo | URL, init: RequestInit | undefined): Promise<Response> {
  const response = await fetch(input, init)
  const url = new URL(input instanceof Request ? input.url : String(input))
  if (url.pathname === '/auth/v1/signup' && response.status >= 500) {
    const body = await response.text()
    // Do not replay signup: its CAPTCHA token is single-use and account creation may have started.
    throw new Error(`Registration failed: POST /auth/v1/signup returned HTTP ${response.status}. Response: ${body}`)
  }
  return response
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  global: { fetch: fetchWithSignupDiagnostics },
})
