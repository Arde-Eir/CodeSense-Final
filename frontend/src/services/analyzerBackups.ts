import { readGrammarDraft, type GrammarDraft } from './analyzerStudio'

const format = 'codesense-analyzer-backup-v1'

export function createAnalyzerBackup(draft: GrammarDraft): string {
  return JSON.stringify({ format, draft }, null, 2)
}

/** Import as an untested draft against the current revision; publishing still requires validation. */
export function readAnalyzerBackup(text: string, activeRevisionId: string | null): GrammarDraft {
  const value: unknown = JSON.parse(text)
  if (value === null || typeof value !== 'object' || !('format' in value) || value.format !== format || !('draft' in value)) throw new TypeError('Select a CodeSense analyzer backup JSON file exported by Analyzer Studio.')
  return { ...readGrammarDraft(value.draft), expectedRevisionId: activeRevisionId }
}
