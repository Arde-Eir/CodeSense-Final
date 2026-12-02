import { Worker } from 'node:worker_threads';
import { join } from 'node:path';
import type { AnalysisRequest, AnalysisResponse } from './analysisContracts';

interface Job {
    id: number;
    input: AnalysisRequest;
    signal: AbortSignal;
    resolve: (value: AnalysisResponse) => void;
    reject: (error: Error) => void;
    queueTimer: NodeJS.Timeout;
    abort: () => void;
}
interface ActiveJob { job: Job; worker: Worker; timer: NodeJS.Timeout }
export interface AnalysisLimits { concurrent: number; queued: number; timeoutMs: number; queueTimeoutMs: number }

function workloadError(message: string, statusCode: number): Error & { statusCode: number } {
    return Object.assign(new Error(message), { name: 'AnalysisWorkloadError', statusCode });
}

/** Owns the bounded queue and lifecycle of external analysis worker threads. */
export class AnalysisWorkers {
    private queue: Job[] = [];
    private readonly active = new Map<number, ActiveJob>();
    private idle: Worker[] = [];
    private readonly slots = new Set<Worker>();
    private readonly closing = new Set<Worker>();
    private nextId = 0;
    private readonly limits: AnalysisLimits;

    constructor(limits: AnalysisLimits) {
        if (Object.values(limits).some(value => !Number.isSafeInteger(value) || value < 1)) throw new RangeError('Analysis worker limits must be positive integers.');
        this.limits = { ...limits };
    }

    run(input: AnalysisRequest, signal: AbortSignal): Promise<AnalysisResponse> {
        if (signal.aborted) return Promise.reject(workloadError('Analysis was cancelled before it started.', 499));
        if (this.active.size >= this.limits.concurrent && this.queue.length >= this.limits.queued) {
            console.warn('Analysis queue is full', { active: this.active.size, queued: this.queue.length });
            return Promise.reject(workloadError('The analysis service is busy. Your code is preserved; retry in 2 seconds.', 503));
        }
        return new Promise((resolve, reject) => {
            const id = ++this.nextId;
            const abort = (): void => this.cancel(id, workloadError('Analysis was cancelled.', 499));
            const queueTimer = setTimeout(() => this.cancel(id, workloadError('Analysis could not start within the queue time limit. Retry in 2 seconds.', 503)), this.limits.queueTimeoutMs);
            const job: Job = { id, input, signal, resolve, reject, queueTimer, abort };
            signal.addEventListener('abort', abort, { once: true });
            this.queue = [...this.queue, job];
            this.drain();
        });
    }

    private cancel(id: number, error: Error): void {
        const active = this.active.get(id);
        if (active) {
            clearTimeout(active.timer);
            active.job.signal.removeEventListener('abort', active.job.abort);
            active.job.reject(error);
            this.closing.add(active.worker);
            void active.worker.terminate();
            return;
        }
        const job = this.queue.find(candidate => candidate.id === id);
        if (!job) return;
        this.queue = this.queue.filter(candidate => candidate.id !== id);
        clearTimeout(job.queueTimer);
        job.signal.removeEventListener('abort', job.abort);
        job.reject(error);
    }

    private drain(): void {
        while (this.active.size < this.limits.concurrent && this.queue.length > 0) {
            const [job, ...remaining] = this.queue;
            this.queue = remaining;
            clearTimeout(job.queueTimer);
            const extension = __filename.endsWith('.ts') ? '.ts' : '.js';
            let worker = this.idle.shift();
            try {
                if (!worker) {
                    worker = new Worker(join(__dirname, `analysisWorker${extension}`), {
                    resourceLimits: { maxOldGenerationSizeMb: 192, stackSizeMb: 4 },
                    execArgv: extension === '.ts' ? ['--require', require.resolve('ts-node/register/transpile-only')] : [],
                    env: extension === '.ts' ? { ...process.env, TS_NODE_PROJECT: join(__dirname, '../../tsconfig.json') } : process.env,
                    });
                    const created = worker;
                    this.slots.add(created);
                    created.once('error', error => {
                        this.closing.add(created);
                        const entry = [...this.active.values()].find(value => value.worker === created);
                        if (entry) { clearTimeout(entry.timer); entry.job.signal.removeEventListener('abort', entry.job.abort); entry.job.reject(error); }
                    });
                    created.once('exit', code => {
                        this.slots.delete(created); this.closing.delete(created);
                        this.idle = this.idle.filter(value => value !== created);
                        const entry = [...this.active.values()].find(value => value.worker === created);
                        if (entry) {
                            clearTimeout(entry.timer); entry.job.signal.removeEventListener('abort', entry.job.abort);
                            this.active.delete(entry.job.id);
                            entry.job.reject(new Error(`Analysis worker exited without a response (exit code ${code}).`));
                        }
                        this.drain();
                    });
                }
            } catch (error) {
                job.signal.removeEventListener('abort', job.abort);
                job.reject(error instanceof Error ? error : new Error(String(error)));
                continue;
            }
            const timer = setTimeout(() => this.cancel(job.id, workloadError('Analysis exceeded its execution time limit. Simplify the program before retrying.', 422)), this.limits.timeoutMs);
            this.active.set(job.id, { job, worker, timer });
            worker.ref();
            const assigned = worker;
            worker.once('message', (message: { response: AnalysisResponse } | { error: string }) => {
                if (this.closing.has(assigned)) return;
                clearTimeout(timer);
                job.signal.removeEventListener('abort', job.abort);
                this.active.delete(job.id);
                if ('error' in message) job.reject(new Error(`Analysis worker failed: ${message.error}`));
                else job.resolve(message.response);
                this.idle = [...this.idle, assigned];
                assigned.unref();
                this.drain();
            });
            worker.postMessage(job.input);
        }
    }
}
