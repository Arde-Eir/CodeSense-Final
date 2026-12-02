import { Worker } from 'node:worker_threads';
import { join } from 'node:path';
import { readFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import type { ASTNode } from '../types';

export interface GrammarFailure {
    message: string;
    line: number;
    column: number;
}

export type GrammarResult = { success: true; ast: ASTNode } | { success: false; error: GrammarFailure };

export const GRAMMAR_CHECKS = [
    'int main() { return 0; }',
    '#include <iostream>\nusing namespace std;\nint main() { int x = 2; cin >> x; cout << x; return 0; }',
    'int add(int a, int b) { return a + b; } int main() { int values[2] = {1, 2}; int x = add(values[0], 2); if (x > 1) { x++; } else { x--; } return x; }',
    'int main() { int x = 0; for (int i = 0; i < 3; i++) { x += i; } while (x < 5) { x++; } do { x--; } while (x > 4); return x; }',
    'int main() { int *p = new int; *p = 2; delete p; switch (2) { case 1: break; default: break; } return 0; }',
];

/** Resolve the checked-in grammar for both ts-node and compiled backend execution. */
export async function readBuiltinGrammar(): Promise<string> {
    return readFile(join(__dirname, '../../grammar/cpp.pegjs'), 'utf8');
}

export function requireGrammar(value: unknown): string {
    if (typeof value !== 'string' || value.trim().length === 0 || Buffer.byteLength(value) > 100_000) {
        throw Object.assign(new TypeError('Grammar must contain between 1 and 100,000 UTF-8 bytes.'), { statusCode: 400 });
    }
    return value;
}

/** Compile and execute edited actions in a bounded worker and an isolated QuickJS VM. */
export async function parseWithGrammar(grammar: string, sources: string[]): Promise<GrammarResult[]> {
    requireGrammar(grammar);
    if (sources.length === 0 || sources.length > 12 || sources.some(source => Buffer.byteLength(source) > 32_000)) {
        throw Object.assign(new RangeError('Grammar tests require 1–12 programs of at most 32,000 UTF-8 bytes each.'), { statusCode: 400 });
    }
    const extension = __filename.endsWith('.ts') ? '.ts' : '.js';
    return new Promise((resolve, reject) => {
        const worker = new Worker(join(__dirname, `grammarWorker${extension}`), {
            workerData: { grammar, sources },
            resourceLimits: { maxOldGenerationSizeMb: 96, stackSizeMb: 4 },
            execArgv: extension === '.ts' ? ['--require', require.resolve('ts-node/register')] : [],
            env: extension === '.ts' ? { ...process.env, TS_NODE_PROJECT: join(__dirname, '../../tsconfig.json') } : process.env,
        });
        const timer = setTimeout(() => {
            void worker.terminate();
            reject(Object.assign(new Error('Grammar compilation or parsing exceeded the 15-second worker limit. Simplify the grammar.'), { statusCode: 422 }));
        }, 15_000);
        worker.once('message', (message: { results: GrammarResult[] } | { error: string }) => {
            clearTimeout(timer);
            if ('error' in message) reject(Object.assign(new Error(message.error), { statusCode: 422 }));
            else resolve(message.results);
        });
        worker.once('error', error => { clearTimeout(timer); reject(error); });
        worker.once('exit', code => {
            clearTimeout(timer);
            reject(new Error(`Grammar worker exited without returning a result (exit code ${code}).`));
        });
    });
}

/** Preserve the existing AST contract for representative foundational programs. */
export async function validateGrammar(grammar: string, example: string): Promise<{ ast: ASTNode; checks: number }> {
    const results = await parseWithGrammar(grammar, [...GRAMMAR_CHECKS, example]);
    const builtin = require('./parser') as { parse(source: string): ASTNode };
    for (const [index, source] of GRAMMAR_CHECKS.entries()) {
        const result = results[index];
        if (!result.success) throw Object.assign(new Error(`Foundation check ${index + 1} failed: ${result.error.message}`), { statusCode: 422 });
        if (!isDeepStrictEqual(result.ast, builtin.parse(source))) {
            throw Object.assign(new Error(`Foundation check ${index + 1} changed the existing analysis tree. Preserve the current AST contract before publishing.`), { statusCode: 422 });
        }
    }
    const exampleResult = results[GRAMMAR_CHECKS.length];
    if (!exampleResult.success) {
        throw Object.assign(new Error(`Example failed at ${exampleResult.error.line}:${exampleResult.error.column}: ${exampleResult.error.message}`), { statusCode: 422 });
    }
    return { ast: exampleResult.ast, checks: GRAMMAR_CHECKS.length };
}
