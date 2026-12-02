import type { AnalysisError } from '../types';
import { stripCommentsAndLiterals } from '../routes/analyzeSupport';

const UNSUPPORTED_PATTERNS: Array<{ re: RegExp; msg: string }> = [
    { re: /template\s*</,
      msg: 'Templates (template<...>) are not supported — the analyzer covers intro/intermediate C++ only.' },
    { re: /std::(vector|map|unordered_map|set|unordered_set|multimap|multiset|list|deque|queue|priority_queue|stack|pair|tuple|array|forward_list|bitset|optional|variant|any)\b/,
      msg: 'STL containers (std::vector, std::map, etc.) are not supported — use plain arrays or basic types.' },
    { re: /#include\s*<(vector|map|unordered_map|set|list|deque|queue|stack|algorithm|utility|tuple|array|functional|memory|optional|variant|bitset|numeric|iterator|ranges)>/,
      msg: 'STL headers (<vector>, <map>, <algorithm>, etc.) are not supported by the analyzer.' },
    { re: /\boperator\s*(==|!=|<=|>=|<|>|\+|-|\*|\/|%|<<|>>|\[\]|\(\)|=|\+=|-=|\*=|\/=)/,
      msg: 'Operator overloading is not supported.' },
    { re: /\b(class|struct)\s+[A-Za-z_][A-Za-z0-9_]*\s*(?::[^{]+)?\{/,
      msg: 'Classes/structs and OOP-style code are not supported — this analyzer focuses on foundational procedural C++.' },
    { re: /\b(public|private|protected)\s*:/,
      msg: 'Access specifiers are part of OOP and are not supported by the foundational analyzer.' },
    { re: /\bthis\s*(?:->|\.)/,
      msg: "'this' member access is part of OOP and is not supported by the foundational analyzer." },
    { re: /\bvirtual\s+\w/,
      msg: 'Virtual functions / polymorphism are not fully analyzed.' },
    { re: /\[\s*(?:[&=]|\w+)?(?:\s*,\s*(?:[&=]|\w+))*\s*\]\s*\(/,
      msg: 'Lambda expressions are not fully supported.' },
    { re: /\bco_await\b|\bco_yield\b|\bco_return\b/,
      msg: 'Coroutines (co_await, co_yield, co_return) are not supported.' },
    { re: /\bconcept\b|\brequires\b/,
      msg: 'C++20 concepts/requires are not supported.' },
  ];


export const ANALYZER_SCOPE = {
    title: "Foundational procedural C++",
    supportedTopics: ["Variables, built-in types, expressions and operators", "Basic console input/output, strings and math", "Conditions, switch statements and loops", "Functions, recursion and plain arrays", "Basic pointers, memory operations and file streams"],
    limitations: [...UNSUPPORTED_PATTERNS.map(rule => rule.msg), "Function overloading is outside the current scope.", "Preprocessing and numerical execution use a simplified model; sizeof has no target-specific byte size.", "Grammar edits change syntax recognition. New semantics, safety checks, lexer rules and visualizations require compatible engine development.", "Campaign lessons and answer-based activities are managed separately in Quest Builder; grammar changes do not generate lessons or answers."],
};

export function inspectUnsupportedFeatures(sourceCode: string): AnalysisError[] {
  const featureScanSource = stripCommentsAndLiterals(sourceCode);
  return UNSUPPORTED_PATTERNS
    .flatMap(({ re, msg }) => {
      const match = re.exec(featureScanSource);
      if (!match) return [];
      const preceding = featureScanSource.slice(0, match.index);
      return [{
        type: 'semantic' as const,
        severity: 'warning' as const,
        message: `Unsupported feature: ${msg}`,
        line: preceding.split('\n').length,
        column: match.index - preceding.lastIndexOf('\n'),
      }];
    });

}

export function hasUnsupportedSyntax(warnings: AnalysisError[]): boolean {
    return warnings.some(warning => /Templates|STL containers|STL headers|Classes\/structs|Access specifiers|'this' member access|Lambda expressions|concepts|Coroutines/.test(warning.message));
}
