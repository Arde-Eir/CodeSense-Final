import { fileURLToPath } from 'node:url'
import { createServer as createViteServer } from 'vite'

/**
 * Keep test optimizations separate from the running app and other test processes.
 * @param {import('vite').InlineConfig} options
 * @returns {Promise<import('vite').ViteDevServer>}
 */
export function createServer(options) {
  return createViteServer({
    ...options,
    cacheDir: fileURLToPath(new URL(`../../node_modules/.vite/tests/${process.pid}`, import.meta.url)),
  })
}
