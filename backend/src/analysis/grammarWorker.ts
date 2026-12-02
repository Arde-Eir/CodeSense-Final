import { parentPort, workerData } from 'node:worker_threads';
import { generate } from 'peggy';
import { getQuickJS } from 'quickjs-emscripten';
import { requireAnalysisTree } from './grammarContract';
import type { GrammarResult } from './grammarRuntime';

/** No Node objects, host functions, filesystem, or network bindings enter the parser VM. */
async function run(): Promise<void> {
    const { grammar, sources } = workerData as { grammar: string; sources: string[] };
    let parserSource: string;
    try {
        parserSource = generate(grammar, { output: 'source', format: 'bare', allowedStartRules: ['Program'] });
    } catch (error) {
        const failure = error as Error & { location?: { start: { line: number; column: number } } };
        const position = failure.location?.start;
        throw new SyntaxError(`Grammar compilation failed${position ? ` at ${position.line}:${position.column}` : ''}: ${failure.message}`);
    }
    const engine = await getQuickJS();
    const results: GrammarResult[] = sources.map(source => {
        const runtime = engine.newRuntime();
        runtime.setMemoryLimit(32 * 1024 * 1024);
        runtime.setMaxStackSize(1024 * 1024);
        const deadline = Date.now() + 500;
        runtime.setInterruptHandler(() => Date.now() > deadline);
        const context = runtime.newContext();
        try {
            const result = context.evalCode(`JSON.stringify((function () {
                const parser = ${parserSource};
                try { return { success: true, ast: parser.parse(${JSON.stringify(source)}) }; }
                catch (error) { return { success: false, error: {
                    message: String(error.message), line: error.location?.start?.line || 0,
                    column: error.location?.start?.column || 0
                } }; }
            })())`);
            if (result.error) {
                result.error.dispose();
                throw new Error('Grammar execution failed or exceeded its 500 ms / 32 MB limit.');
            }
            const serialized = context.getString(result.value);
            result.value.dispose();
            if (serialized.length > 2_000_000) throw new RangeError('Grammar result exceeds 2 MB.');
            const parsed: { success?: boolean; ast?: unknown; error?: { message?: string; line?: number; column?: number } } = JSON.parse(serialized);
            if (parsed.success === true) return { success: true, ast: requireAnalysisTree(parsed.ast) };
            if (parsed.success !== false || typeof parsed.error?.message !== 'string' ||
                typeof parsed.error.line !== 'number' || typeof parsed.error.column !== 'number') {
                throw new TypeError('Grammar returned an invalid parsing response.');
            }
            return { success: false, error: { message: parsed.error.message, line: parsed.error.line, column: parsed.error.column } };
        } finally {
            context.dispose();
            runtime.dispose();
        }
    });
    parentPort!.postMessage({ results });
}

void run().catch((error: Error) => { parentPort!.postMessage({ error: error.message }); });
