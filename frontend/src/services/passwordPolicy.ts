export const MIN_PASSWORD_CHARACTERS = 8
export const MAX_PASSWORD_BYTES = 72

const COMMON_PASSWORDS: ReadonlySet<string> = new Set([
  '12345678', '123456789', '1234567890', '11111111', '00000000', '87654321',
  'password', 'password1', 'password123', 'password123!', 'qwerty123', 'qwertyuiop',
  'asdfghjk', 'asdfghjkl', 'abcdefgh', 'abc12345', 'iloveyou', 'letmein123',
  'welcome1', 'welcome123', 'admin123', 'admin1234', 'changeme', 'codesense',
])

export interface PasswordRequirements {
  longEnough: boolean
  withinByteLimit: boolean
  uncommon: boolean
}

/** Spaces are preserved, and Unicode characters count the same way as Supabase Auth. */
export function getPasswordRequirements(password: string): PasswordRequirements {
  return {
    longEnough: Array.from(password).length >= MIN_PASSWORD_CHARACTERS,
    withinByteLimit: new TextEncoder().encode(password).length <= MAX_PASSWORD_BYTES,
    uncommon: password.trim().length > 0 && !COMMON_PASSWORDS.has(password.trim().toLowerCase()),
  }
}

export function getPasswordPolicyError(password: string): string | null {
  const requirements = getPasswordRequirements(password)
  if (!requirements.longEnough) return 'Secret code must contain at least 8 characters. Spaces and passphrases are welcome.'
  if (!requirements.withinByteLimit) return 'Secret code exceeds the 72-byte limit. Use fewer characters; emoji and accented characters can use multiple bytes.'
  if (!requirements.uncommon) return 'This secret code is too common. Choose a unique password or passphrase.'
  return null
}

/** Only a five-character SHA-1 prefix leaves the browser; the full hash stays local. */
export async function isPasswordBreached(password: string, signal: AbortSignal): Promise<boolean> {
  const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(password))
  const hash = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('').toUpperCase()
  const endpoint = `https://api.pwnedpasswords.com/range/${hash.slice(0, 5)}`
  for (let attempt = 1; attempt <= 2; attempt++) {
    signal.throwIfAborted()
    try {
      const response = await fetch(endpoint, {
        headers: { 'Add-Padding': 'true' },
        credentials: 'omit', referrerPolicy: 'no-referrer',
        signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
      })
      const body = await response.text()
      if (!response.ok) {
        throw new Error(`The breached-password check failed (HTTP ${response.status}): ${body}. Please try again before submitting.`)
      }
      const rows = body.trim().split(/\r?\n/)
      if (rows.some(row => !/^[A-F0-9]{35}:[0-9]+$/.test(row))) {
        throw new TypeError('The breached-password service returned an invalid response. Please try again before submitting.')
      }
      return rows.some(row => row.slice(0, 35) === hash.slice(5) && Number(row.slice(36)) > 0)
    } catch (error) {
      signal.throwIfAborted()
      console.warn('Breached-password check failed', { attempt, errorType: error instanceof Error ? error.name : typeof error })
      if (attempt === 2) throw error
    }
  }
  throw new Error('The breached-password check exhausted its attempts. Please try again before submitting.')
}

/** All application password writes validate before contacting Auth. */
export async function validateNewPassword(password: string): Promise<void> {
  const error = getPasswordPolicyError(password)
  if (error !== null) throw new TypeError(error)
  if (await isPasswordBreached(password, new AbortController().signal)) {
    throw new TypeError('This secret code has appeared in a data breach. Choose a different password or passphrase.')
  }
}
