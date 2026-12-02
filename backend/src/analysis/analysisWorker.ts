import '../instrument';
import { parentPort } from 'node:worker_threads';
import { analyzeProgram } from './analyzeProgram';
import type { AnalysisRequest } from './analysisContracts';

parentPort!.on('message', (input: AnalysisRequest) => {
    void analyzeProgram(input)
        .then(response => parentPort!.postMessage({ response }))
        .catch((error: Error) => parentPort!.postMessage({ error: error.message }));
});
