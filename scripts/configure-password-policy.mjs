// @ts-check

/** @returns {Promise<void>} Applies only password settings supported by Supabase Free. */
async function configurePasswordPolicy() {
  const projectRef = process.env.SUPABASE_PROJECT_REF?.trim();
  const accessToken = process.env.SUPABASE_ACCESS_TOKEN?.trim();
  if (!projectRef || !/^[a-z0-9]{20}$/.test(projectRef)) throw new TypeError('Set SUPABASE_PROJECT_REF to the 20-character project reference from your Supabase dashboard.');
  if (!accessToken) throw new TypeError('Set SUPABASE_ACCESS_TOKEN to a Supabase personal access token with permission to update Auth configuration. Keep this token out of frontend environment files.');
  const endpoint = `https://api.supabase.com/v1/projects/${projectRef}/config/auth`;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const response = await fetch(endpoint, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ password_min_length: 8, password_required_characters: '' }),
        signal: AbortSignal.timeout(15000),
      });
      const body = await response.text();
      if (!response.ok) {
        throw Object.assign(new Error(`Updating Supabase Auth password settings failed: PATCH ${endpoint} (HTTP ${response.status}): ${body.replaceAll(accessToken, '[redacted]')}`), { statusCode: response.status });
      }
      /** @type {{ password_min_length: number; password_required_characters: string | null }} */
      const applied = JSON.parse(body);
      if (!applied || applied.password_min_length !== 8 || (applied.password_required_characters !== '' && applied.password_required_characters !== null)) {
        throw new TypeError('Supabase did not confirm an eight-character minimum with no required character classes. Check the project Auth settings.');
      }
      // Auth config can contain SMTP credentials; never print the response object.
      console.info('Supabase Free password settings applied', { projectRef, minimumCharacters: 8, requiredCharacterClasses: 'none' });
      return;
    } catch (error) {
      if (error instanceof Error && 'statusCode' in error && typeof error.statusCode === 'number' && error.statusCode < 500) throw error;
      console.warn('Supabase password configuration request failed', { projectRef, attempt, errorType: error instanceof Error ? error.name : typeof error });
      if (attempt === 2) throw error;
    }
  }
}

await configurePasswordPolicy();
