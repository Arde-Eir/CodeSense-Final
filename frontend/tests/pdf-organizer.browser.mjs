import assert from 'node:assert/strict'
import { test } from 'node:test'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from './helpers/viteTestServer.mjs'

const executable = process.env.CODESENSE_CHROMIUM_EXECUTABLE ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

// Use the native modal, canvas, layout, and game components with a long import at both widths.
for (const width of [1440, 500]) {
  test(`PDF review keeps long imports navigable and renders real mini-games at ${width}px`, { skip: existsSync(executable) ? false : 'Set CODESENSE_CHROMIUM_EXECUTABLE for the PDF workspace browser check.', timeout: 60000 }, async () => {
    const profile = await mkdtemp(join(tmpdir(), 'codesense-pdf-review-'))
    let finish
    const result = new Promise(resolve => { finish = resolve })
    const server = await createServer({
      root: fileURLToPath(new URL('../', import.meta.url)), server: { host: '127.0.0.1', port: 0, hmr: false, ws: false },
      optimizeDeps: { noDiscovery: true, include: ['react', 'react-dom/client', 'react/jsx-dev-runtime'] },
      plugins: [{ name: 'pdf-workspace-check', configureServer(vite) {
        vite.middlewares.use('/__pdf-result', (request, response) => {
          let body = ''
          request.on('data', chunk => { body += chunk })
          request.on('end', () => { response.end('OK', () => finish(JSON.parse(body))) })
        })
        vite.middlewares.use('/__pdf-check', async (_request, response, next) => {
          try {
            const html = await vite.transformIndexHtml('/__pdf-check', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><script>window.addEventListener("error",event=>fetch("/__pdf-result",{method:"POST",body:JSON.stringify({ok:false,error:event.error?.stack??event.message})}));window.addEventListener("unhandledrejection",event=>fetch("/__pdf-result",{method:"POST",body:JSON.stringify({ok:false,error:String(event.reason?.stack??event.reason)})}));</script><style>body{margin:0}button,input,select,textarea{box-sizing:border-box;font:inherit}button{cursor:pointer}.btn{border:1px solid #bbc9d8;border-radius:6px;padding:8px 14px;background:white}.form-control,.form-select{width:100%;padding:10px;border:1px solid #bbc9d8;border-radius:6px}label{display:block}</style></head><body><main id="root" class="admin-shell"></main><script type="module" src="/tests/fixtures/pdf-organizer-check.mjs"></script></body></html>')
            response.setHeader('Content-Type', 'text/html'); response.end(html)
          } catch (error) { next(error) }
        })
      } }],
    })
    let child
    let deadline
    try {
      await server.listen()
      const address = server.httpServer.address()
      assert.ok(address && typeof address === 'object')
      child = spawn(executable, ['--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-background-timer-throttling', `--window-size=${width},1000`, `--user-data-dir=${profile}`, `http://127.0.0.1:${address.port}/__pdf-check`], { windowsHide: true, stdio: 'ignore' })
      const timeout = new Promise((_, reject) => { deadline = setTimeout(() => reject(new Error('Native PDF workspace check did not complete within 45 seconds.')), 45000) })
      const exited = new Promise((_, reject) => { child.once('error', reject); child.once('exit', code => reject(new Error(`Chromium exited before the PDF check completed (code ${code}).`))) })
      const outcome = await Promise.race([result, timeout, exited])
      console.log('PDF workspace browser result', outcome)
      assert.equal(outcome.ok, true, outcome.error)
      assert.ok(outcome.sections >= 60)
      assert.ok(width === 1440 ? outcome.width > 1000 : outcome.width <= 767)
    } finally {
      clearTimeout(deadline)
      await server.close()
      if (child && child.exitCode === null) await new Promise(resolve => { child.once('exit', resolve); child.kill() })
      if (dirname(resolve(profile)) !== resolve(tmpdir()) || !profile.includes('codesense-pdf-review-')) throw new Error('Refusing to remove a browser profile outside the PDF test temporary directory.')
      await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
    }
  })
}
