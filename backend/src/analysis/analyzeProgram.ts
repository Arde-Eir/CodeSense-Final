import type { AnalysisRequest, AnalysisResponse } from './analysisContracts';
import { inspectUnsupportedFeatures, hasUnsupportedSyntax } from './analyzerScope';
import { parseWithGrammar } from './grammarRuntime';
import { captureException } from '@sentry/node';
import { tokenize } from './lexer';
import { TypeChecker } from './typechecker';
import { SymbolicExecutor } from './symbolicexe';
import { CFGGenerator } from './cfgGenerator';
import { CognitiveComplexity, CyclomaticComplexity } from './scoring';
import type {
  ASTNode,
  AnalysisError,
  IncludeNode,
  ProgramNode,
  SafetyCheck,
} from '../types';
import { Translator } from './translator';
import { GameEngine } from '../gamification/GameEngine';
import {
  errorMessage,
  isAnalysisPhaseError,
  runAnalysisPhase,
} from './phaseErrors';
import {
  buildSymbolicTrace,
  collectAstBeginnerWarnings,
  dedupeWarnings,
  detectFunctionOverloads,
  filterUserSymbols,
  formatWarningExplanation,
  getCleanAST,
  getNamespaceName,
  getSyntaxErrorLocation,
  normalizePastedSourceCode,
  stripCommentsAndLiterals,
} from '../routes/analyzeSupport';


function reply(statusCode: number, body: AnalysisResponse['body']): AnalysisResponse { return { statusCode, body }; }

type ParserModule = {
  parse(source: string): ASTNode;
};

const parser = require('../analysis/parser') as ParserModule;

const STD_LIB_SYMBOLS = [
  'cout', 'cin', 'endl', 'cerr', 'clog', 'string',
  'setw', 'setprecision', 'fixed', 'showpoint', 'left', 'right',
  'boolalpha', 'noboolalpha', 'getline',
  'pow', 'sqrt', 'abs', 'fabs', 'ceil', 'floor', 'round',
  'stoi', 'stod', 'stof', 'stol', 'stoul', 'to_string',
  'ifstream', 'ofstream', 'fstream',
  'system', 'exit', 'rand', 'srand',
];

const DEPENDENCY_RULES: Array<{
  header: string;
  alternateHeaders?: string[];
  legacyHeaders?: string[];
  pattern: RegExp;
  message: string;
}> = [
  {
    header: 'iostream',
    legacyHeaders: ['iostream.h', 'stdio.h', 'cstdio'],
    pattern: /\b(?:std::)?(cout|cin|cerr|clog|endl)\b/,
    message: "I/O objects/manipulators (cout, cin, cerr, endl, etc.) require '#include <iostream>'",
  },
  {
    header: 'iomanip',
    legacyHeaders: ['iomanip.h'],
    pattern: /\b(?:std::)?(setw|setprecision|setfill)\s*\(|(?:<<|\bstd::)\s*(fixed|showpoint|left|right|boolalpha|noboolalpha)\b/,
    message: "Formatting manipulators (setw, setprecision, fixed, etc.) require '#include <iomanip>'",
  },
  {
    header: 'string',
    legacyHeaders: ['string.h', 'cstring'],
    pattern: /\b(?:std::)?string\b|\b(?:std::)?(getline|stoi|stod|stof|stol|stoul|to_string)\s*\(/,
    message: "String types/functions (string, getline, stoi, to_string, etc.) require '#include <string>'",
  },
  {
    header: 'cmath',
    alternateHeaders: ['math.h'],
    pattern: /\b(?:std::)?(pow|sqrt|abs|fabs|ceil|floor|round|fmod|log|log2|log10|exp|sin|cos|tan|asin|acos|atan|atan2)\s*\(/,
    message: "Math functions (pow, sqrt, etc.) require '#include <cmath>'",
  },
  {
    header: 'fstream',
    legacyHeaders: ['fstream.h'],
    pattern: /\b(?:std::)?(ifstream|ofstream|fstream)\b/,
    message: "File stream types (ifstream, ofstream, fstream) require '#include <fstream>'",
  },
  {
    header: 'cstdlib',
    legacyHeaders: ['stdlib.h'],
    pattern: /\b(?:std::)?(rand|srand|exit|system)\s*\(/,
    message: "C standard utility functions (rand, srand, exit, system) require '#include <cstdlib>'",
  },
];

export async function analyzeProgram(input: AnalysisRequest): Promise<AnalysisResponse> {
  const hintsUsed = input.hintsUsed;
  const sourceCode = normalizePastedSourceCode(input.sourceCode);

  if (!sourceCode.trim()) {
    return reply(400, {
      success: false,
      errors: [{ type: 'semantic', severity: 'error', message: 'No source code provided.', line: 0 }],
      warnings: [],
      explanations: ['❌ **Status:** No source code received.'],
      tokens: [], ast: null, symbolTable: {}, safetyChecks: [], cfg: { nodes: [], edges: [] },
      cognitiveComplexity: 0, cyclomaticComplexity: { score: 0, rating: 'low', interpretation: '', edges: 0, nodes: 0 },
      symbolicExecution: [], logs: [],
      gamification: { xpEarned: 0, qualityBonus: 0, levelTitle: 'Squire' },
    });
  }

  const grammar = input.grammar;
  const unsupportedWarnings = inspectUnsupportedFeatures(sourceCode);

  const lexResult = tokenize(sourceCode);

  if (lexResult.errors.length > 0) {
    return reply(200, {
      success: false,
      tokens: lexResult.tokens,
      errors: lexResult.errors.map(err => ({
        ...err, type: 'lexical', severity: 'error',
      })),
      warnings: [],
      ast: null,
      symbolTable: {},
      safetyChecks: [],
      cfg: { nodes: [], edges: [] },
      cognitiveComplexity: 0,
      cyclomaticComplexity: { score: 0, rating: 'low', interpretation: '', edges: 0, nodes: 0 },
      symbolicExecution: [],
      logs: [],
      gamification: { xpEarned: 0, qualityBonus: 0, levelTitle: 'Squire' },
      explanations: [
        '❌ **Status:** Lexical Analysis Failed.',
        ...lexResult.errors.map(e => `🔤 **Lexical Error (L${e.line}:C${e.column}):** ${e.message}`),
        ...unsupportedWarnings.map(w => `⚠️ **Note:** ${w.message}`),
      ],
    });
  }

  const unsupportedFatal = hasUnsupportedSyntax(unsupportedWarnings);
  if (unsupportedFatal) {
    return reply(200, {
      success: false,
      tokens: lexResult.tokens,
      errors: unsupportedWarnings.map(w => ({
        type: 'semantic' as const,
        severity: 'error' as const,
        message: w.message,
        line: w.line,
        column: w.column,
      })),
      warnings: [],
      ast: null,
      symbolTable: {},
      safetyChecks: [],
      cfg: { nodes: [], edges: [] },
      cognitiveComplexity: 0,
      cyclomaticComplexity: { score: 0, rating: 'low', interpretation: '', edges: 0, nodes: 0 },
      symbolicExecution: [],
      logs: [],
      gamification: { xpEarned: 0, qualityBonus: 0, levelTitle: 'Squire' },
      explanations: [
        '❌ **Status:** Unsupported C++ Feature',
        ...unsupportedWarnings.map(w => `⚠️ **Unsupported Feature:** ${w.message}`),
        '💡 **Tip:** This analyzer supports intro/intermediate C++: functions, arrays, pointers, loops, conditionals, basic I/O, math, and file streams.',
      ],
    });
  }

  let ast: ASTNode | null = null;
  try {
    if (grammar === null) {
      ast = parser.parse(sourceCode);
    } else {
      const [result] = await parseWithGrammar(grammar, [sourceCode]);
      if (!result.success) throw Object.assign(new Error(result.error.message), {
        location: { start: { line: result.error.line, column: result.error.column } },
      });
      ast = result.ast;
    }
  } catch (syntaxError: unknown) {
    const syntaxMessage = errorMessage(syntaxError);
    const syntaxLocation = getSyntaxErrorLocation(syntaxError);
    const unsupportedHints = unsupportedWarnings.length > 0
      ? unsupportedWarnings.map(w => `⚠️ **Unsupported Feature:** ${w.message}`)
      : [];
    return reply(200, {
      success: false,
      tokens: lexResult.tokens,
      ast: getCleanAST(ast),
      errors: [
        {
          type: 'syntactic',
          message: syntaxMessage,
          line: syntaxLocation.line,
          column: syntaxLocation.column,
          severity: 'error',
        },
        ...unsupportedWarnings,
      ],
      warnings: [],
      symbolTable: {},
      safetyChecks: [],
      cfg: { nodes: [], edges: [] },
      cognitiveComplexity: 0,
      cyclomaticComplexity: { score: 0, rating: 'low', interpretation: '', edges: 0, nodes: 0 },
      symbolicExecution: [],
      logs: [],
      gamification: { xpEarned: 0, qualityBonus: 0, levelTitle: 'Squire' },
      explanations: [
        `❌ **Status:** Syntax Error Detected`,
        `🔧 **Line ${syntaxLocation.line}:** ${syntaxMessage}`,
        ...unsupportedHints,
        ...(unsupportedWarnings.length > 0 ? ['💡 **Tip:** This analyzer supports intro/intermediate C++ — remove unsupported features and try again.'] : []),
      ],
    });
  }

  const overloadErrors = detectFunctionOverloads(ast);
  if (overloadErrors.length > 0) {
    return reply(200, {
      success: false,
      tokens: lexResult.tokens,
      errors: overloadErrors,
      warnings: [],
      ast: getCleanAST(ast),
      symbolTable: {},
      safetyChecks: [],
      cfg: { nodes: [], edges: [] },
      cognitiveComplexity: 0,
      cyclomaticComplexity: { score: 0, rating: 'low', interpretation: '', edges: 0, nodes: 0 },
      symbolicExecution: [],
      logs: [],
      gamification: { xpEarned: 0, qualityBonus: 0, levelTitle: 'Squire' },
      explanations: [
        '❌ **Status:** Unsupported C++ Feature',
        ...overloadErrors.map(e => `⚠️ **Unsupported Feature:** ${e.message}`),
        '💡 **Tip:** Use one function name per behavior. This analyzer teaches foundational procedural C++, so function overloading is intentionally excluded.',
      ],
    });
  }

  try {
    const sourceForDependencyScan = stripCommentsAndLiterals(sourceCode);
    const usesIo = /\b(cout|cin|endl|cerr|clog|getline)\b/.test(sourceForDependencyScan);
    const usesStdPrefix = /\bstd::/.test(sourceForDependencyScan);
    const namespaceName = getNamespaceName(ast);
    const hasUsingStd = namespaceName === 'std' || usesStdPrefix;

    const directives = ast.type === 'Program' ? (ast as ProgramNode).directives : [];
    const includedHeaders = new Set(
      directives
        .filter((directive): directive is IncludeNode => directive.type === 'Include')
        .map(directive => directive.name),
    );

    const hasHeader = (name: string) => includedHeaders.has(name);

    const depErrors: AnalysisError[] = [];

    DEPENDENCY_RULES.forEach(rule => {
      const headers = [rule.header, ...(rule.alternateHeaders || [])];
      if (rule.pattern.test(sourceForDependencyScan) && !headers.some(hasHeader)) {
        const wrongHeader = (rule.legacyHeaders || []).find(hasHeader);
        depErrors.push({
          type: 'semantic',
          severity: 'error',
          message: wrongHeader
            ? `Wrong preprocessor directive: '#include <${wrongHeader}>' does not satisfy this C++ use. Use '#include <${rule.header}>'.`
            : `Missing preprocessor directive: ${rule.message}`,
          line: 1,
          column: 1,
        });
      }
    });

    if (usesIo && !hasUsingStd) {
      depErrors.push({
        type: 'semantic', severity: 'error',
        message: "Strict Error: 'cout/cin/cerr' requires 'using namespace std;' (or 'std::' prefix)",
        line: 2, column: 1,
      });
    }

    if (depErrors.length > 0) {
      return reply(200, {
        success: false,
        tokens: lexResult.tokens,
        ast,
        errors: depErrors,
        warnings: [],
        symbolTable: {},
        safetyChecks: [],
        cfg: { nodes: [], edges: [] },
        cognitiveComplexity: 0,
        cyclomaticComplexity: { score: 0, rating: 'low', interpretation: '', edges: 0, nodes: 0 },
        symbolicExecution: [],
        logs: [],
        gamification: { xpEarned: 0, qualityBonus: 0, levelTitle: 'Squire' },
        explanations: ['❌ **Status:** Strict Dependency Check Failed.', ...depErrors.map(e => `🔗 ${e.message}`)],
      });
    }

    const typeChecker = new TypeChecker();
    const typeResult = runAnalysisPhase('Type checker', () => typeChecker.check(ast));

    const semanticErrors = typeResult.errors.filter(e => e.severity === 'error');
    const semanticWarnings = typeResult.errors.filter(
      e =>
        e.severity === 'warning' &&
        !STD_LIB_SYMBOLS.some(
          sym => e.message.includes(`'${sym}'`) && e.message.toLowerCase().includes('unused'),
        ),
    );
    const extraWarnings = collectAstBeginnerWarnings(ast);
    const combinedWarnings = dedupeWarnings([...semanticWarnings, ...extraWarnings]);

    if (semanticErrors.length > 0) {
      // Build partial CFG even on semantic error so the frontend can show
      // what was parsed successfully.
      const partialCfg = runAnalysisPhase(
        'Partial control-flow graph generation',
        () => new CFGGenerator().generate(ast),
      );

      return reply(200, {
        success: false,
        tokens: lexResult.tokens,
        ast: getCleanAST(ast),
        symbolTable: filterUserSymbols(typeResult.symbolTable),
        errors: semanticErrors,
        warnings: combinedWarnings,
        safetyChecks: [],
        cfg: partialCfg,
        cognitiveComplexity: 0,
        cyclomaticComplexity: { score: 0, rating: 'low', interpretation: '', edges: 0, nodes: 0 },
        symbolicExecution: [],
        logs: [],
        gamification: { xpEarned: 0, qualityBonus: 0, levelTitle: 'Squire' },
        explanations: [
          '❌ **Status:** Semantic Analysis Failed',
          ...semanticErrors.map(e => `🚨 **Error (L${e.line}):** ${e.message}`),
          ...combinedWarnings.map(formatWarningExplanation),
        ],
      });
    }

    const executor = new SymbolicExecutor(typeResult.symbolTable);
    const safetyChecks: SafetyCheck[] = runAnalysisPhase(
      'Symbolic execution',
      () => executor.execute(ast),
    );

    const symbolicExecution = executor.valueTrace.length > 0
      ? executor.valueTrace
      : buildSymbolicTrace(typeResult.symbolTable);

    const cfg = runAnalysisPhase(
      'Control-flow graph generation',
      () => new CFGGenerator().generate(ast),
    );

    const mentorExplanations = runAnalysisPhase(
      'Mentor explanation generation',
      () => new Translator().translate(ast),
    );

    const cleanAstForScoring = getCleanAST(ast);
    const complexityScore = runAnalysisPhase(
      'Cognitive complexity calculation',
      () => new CognitiveComplexity().calculate(cleanAstForScoring),
    );
    const cyclomaticResult = runAnalysisPhase(
      'Cyclomatic complexity calculation',
      () => new CyclomaticComplexity().calculate(cleanAstForScoring),
    );

     const gameEngine = new GameEngine();
     const rawLevel = input.currentLevel;
      const currentLevel: 1 | 2 | 3 | 4 | 5 =
    rawLevel === 2 ? 2
    : rawLevel === 3 ? 3
    : rawLevel === 4 ? 4
    : rawLevel === 5 ? 5
    : 1;  // caller sends actual user level
    const reward = gameEngine.calculateReward(
      {
        cognitiveComplexity: complexityScore,
        cyclomaticComplexity: cyclomaticResult,
        errors: [],
        safetyChecks,
      },
      hintsUsed,
    );
    return reply(200, {
    success: true,
    tokens: lexResult.tokens,
    ast: getCleanAST(ast),
    symbolTable: filterUserSymbols(typeResult.symbolTable),
    safetyChecks,
    symbolicExecution,
    cfg,
    cognitiveComplexity: complexityScore,
    cyclomaticComplexity: cyclomaticResult,
    // LogsTab uses this status message to identify successful analysis.
    explanations: [
        "✅ **Status:** Analysis Successful",
        ...combinedWarnings.map(formatWarningExplanation),
        ...unsupportedWarnings.map(w => `⚠️ **Unsupported Feature:** ${w.message}`),
        ...mentorExplanations,
    ],
    logs: [
        { message: "Phase 1: Lexical & Syntactic analysis passed.", severity: "info" },
        { message: "Phase 2: Semantic validation successful.", severity: "info" },
        { message: "Phase 3: Symbolic execution complete.", severity: "success" }
    ],
    errors: [],
    warnings: combinedWarnings,
    gamification: {
        xpEarned: reward.xp,
        qualityBonus: reward.bonus,
        levelTitle: gameEngine.getLevelTitle(currentLevel),
    },
});

  } catch (criticalError: unknown) {
    const phase = isAnalysisPhaseError(criticalError)
      ? criticalError.phase
      : 'Analysis pipeline';
    const message = errorMessage(criticalError);
    captureException(criticalError, { tags: { analysisPhase: phase } });
    console.error('Analysis engine failure', {
      phase,
      message,
      stack: criticalError instanceof Error ? criticalError.stack : undefined,
    });
    return reply(500, {
      success: false,
      tokens: lexResult.tokens,
      ast: getCleanAST(ast),
      errors: [{
        type: 'semantic',
        severity: 'error',
        message: `Internal analysis failure during ${phase}.`,
        line: 0,
      }],
      warnings: [],
      symbolTable: {},
      safetyChecks: [],
      cfg: { nodes: [], edges: [] },
      cognitiveComplexity: 0,
      cyclomaticComplexity: { score: 0, rating: 'low', interpretation: '', edges: 0, nodes: 0 },
      symbolicExecution: [],
      logs: [],
      gamification: { xpEarned: 0, qualityBonus: 0, levelTitle: 'Squire' },
      explanations: [
        '❌ **Status:** The analysis engine encountered an unexpected error.',
        `🚨 **Failed phase:** ${phase}. Please retry and report this failure if it persists.`
      ],
    });
  }
}
