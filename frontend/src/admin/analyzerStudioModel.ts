export interface GuidedGrammarOption {
  id: 'and' | 'or'
  title: string
  explanation: string
  original: string
  replacement: string
  example: string
}

/** Curated C++ spellings map to existing operators; they do not introduce new analysis types. */
export const GUIDED_GRAMMAR_OPTIONS: readonly GuidedGrammarOption[] = [
  { id: 'and', title: 'Allow “and” in conditions', explanation: 'Students can write “and” instead of &&. Both conditions must be true.', original: '(_ "&&" _ BitwiseOr)*', replacement: '(_ ("&&" / "and" !IdentChar) _ BitwiseOr)*', example: 'int main() {\n    bool ready = true and false;\n    return 0;\n}' },
  { id: 'or', title: 'Allow “or” in conditions', explanation: 'Students can write “or” instead of ||. At least one condition must be true.', original: '(_ "||" _ LogicalAnd)*', replacement: '(_ ("||" / "or" !IdentChar) _ LogicalAnd)*', example: 'int main() {\n    bool ready = true or false;\n    return 0;\n}' },
]

export const ANALYZER_EXAMPLES = [
  { id: 'variables', title: 'Variables & calculations', explanation: 'A short program with named values and arithmetic.', source: 'int main() {\n    int total = 12;\n    int divisor = 2;\n    int result = total / divisor;\n    return result;\n}' },
  { id: 'conditions', title: 'Making a decision', explanation: 'A condition chooses which result to return.', source: 'int main() {\n    int score = 85;\n    if (score >= 75) {\n        return 1;\n    }\n    return 0;\n}' },
  { id: 'loops', title: 'Repeating a step', explanation: 'A loop counts from zero to three.', source: 'int main() {\n    int count = 0;\n    while (count < 3) {\n        count = count + 1;\n    }\n    return count;\n}' },
  { id: 'functions', title: 'Using a function', explanation: 'One function adds two values; main uses its result.', source: 'int add(int first, int second) {\n    return first + second;\n}\nint main() {\n    return add(2, 3);\n}' },
] as const

export function grammarOptionStatus(grammar: string, option: GuidedGrammarOption): 'available' | 'added' | 'custom' {
  if (grammar.includes(option.replacement)) return 'added'
  return grammar.split(option.original).length === 2 ? 'available' : 'custom'
}

/** Refuse to rewrite an unfamiliar custom rule, preserving the professor's existing draft. */
export function applyGrammarOption(grammar: string, option: GuidedGrammarOption): string {
  const status = grammarOptionStatus(grammar, option)
  if (status !== 'available') throw new Error(status === 'added' ? `${option.title} is already in this draft.` : `Cannot apply ${option.title}: this draft has a customized operator rule. Ask the system maintainer to review it in the advanced editor.`)
  return grammar.replace(option.original, option.replacement)
}

export function removeGrammarOption(grammar: string, option: GuidedGrammarOption): string {
  if (grammar.split(option.replacement).length !== 2) throw new Error(`Cannot remove ${option.title}: the matching prepared rule is missing or has been customized.`)
  return grammar.replace(option.replacement, option.original)
}
