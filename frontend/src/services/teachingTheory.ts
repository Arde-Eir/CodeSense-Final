import type { TheorySection } from '@/types/campaign'

export interface TeachingTheory { description: string | null; tutorialTitle: string | null; tutorialBody: string | null; sections: TheorySection[] }
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('A saved Campaign example must contain structured theory.')
  return value as Record<string, unknown>
}
function text(value: unknown): string { if (typeof value !== 'string') throw new TypeError('Saved Campaign theory contains a non-text field.'); return value }
function list<Value>(value: unknown, parse: (entry: unknown) => Value): Value[] { if (!Array.isArray(value)) throw new TypeError('Saved Campaign theory contains an invalid list.'); return value.map(parse) }
function nullableText(value: unknown): string | null { return value === null ? null : text(value) }
function section(value: unknown): TheorySection {
  const row = object(value)
  const result: TheorySection = {}
  if (row.type !== undefined && row.type !== null) {
    if (!['default','code','did_you_know','mistake','diagram','tip','summary','table'].includes(text(row.type))) throw new TypeError('Saved Campaign theory has an invalid section type.')
    result.type = row.type as TheorySection['type']
  }
  for (const field of ['heading','body','language','code','code_caption','diagram','diagram_caption'] as const) if (row[field] !== undefined && row[field] !== null) result[field] = text(row[field])
  if (row.items !== undefined && row.items !== null) result.items = list(row.items, value => { const item = object(value); return { term: text(item.term), definition: text(item.definition) } })
  if (row.mistakes !== undefined && row.mistakes !== null) result.mistakes = list(row.mistakes, value => { const item = object(value); return { wrong: text(item.wrong), right: text(item.right), explanation: text(item.explanation) } })
  if (row.tips !== undefined && row.tips !== null) result.tips = list(row.tips, value => { const item = object(value); return { title: text(item.title), body: text(item.body), ...(item.icon === undefined || item.icon === null ? {} : { icon: text(item.icon) }) } })
  if (row.bullets !== undefined && row.bullets !== null) result.bullets = list(row.bullets, text)
  if (row.table_headers !== undefined && row.table_headers !== null) result.table_headers = list(row.table_headers, text)
  if (row.table_rows !== undefined && row.table_rows !== null) result.table_rows = list(row.table_rows, value => list(value, text))
  return result
}
export function parseTeachingTheory(value: unknown): TeachingTheory {
  const row = object(value)
  return { description: nullableText(row.description), tutorialTitle: nullableText(row.tutorial_title), tutorialBody: nullableText(row.tutorial_body), sections: row.theory_sections === null ? [] : list(row.theory_sections, section) }
}
