import assert from 'node:assert/strict'
import { test } from 'node:test'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from './helpers/viteTestServer.mjs'

const executable = process.env.CODESENSE_CHROMIUM_EXECUTABLE ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

// Boot the actual entry point, router, editor and graph without replacing their browser modules.
test('the application boots Sandbox, its real editor and graph, public routes and guest access guards', { skip: existsSync(executable) ? false : 'Set CODESENSE_CHROMIUM_EXECUTABLE for the full application startup check.', timeout: 120000 }, async () => {
  const profile = await mkdtemp(join(tmpdir(), 'codesense-app-startup-'))
  let finish
  const result = new Promise(resolve => { finish = resolve })
  const index = await readFile(new URL('../index.html', import.meta.url), 'utf8')
  const server = await createServer({
    root: fileURLToPath(new URL('../', import.meta.url)), server: { host: '127.0.0.1', port: 0, hmr: false, ws: false },
    define: { 'import.meta.env.VITE_SENTRY_DSN': JSON.stringify('') },
    plugins: [{ name: 'application-startup-check', configureServer(vite) {
      vite.middlewares.use('/__startup-result', (request, response) => {
        let body = ''
        request.on('data', chunk => { body += chunk })
        request.on('end', () => response.end('OK', () => finish(JSON.parse(body))))
      })
      vite.middlewares.use('/__startup-check', async (_request, response, next) => {
        try {
          const setup = '<script>sessionStorage.setItem("guestMode","true");history.replaceState(null,"","/sandbox");window.addEventListener("error",event=>fetch("/__startup-result",{method:"POST",body:JSON.stringify({ok:false,error:event.error?.stack??event.message})}));window.addEventListener("unhandledrejection",event=>fetch("/__startup-result",{method:"POST",body:JSON.stringify({ok:false,error:String(event.reason?.stack??event.reason)})}));</script>'
          const html = await vite.transformIndexHtml('/__startup-check', index.replace('<div id="root"></div>', `${setup}<div id="root"></div>`).replace('</body>', '<script type="module" src="/tests/fixtures/application-startup-check.mjs"></script></body>'))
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
    child = spawn(executable, ['--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-background-timer-throttling', '--window-size=1440,1000', `--user-data-dir=${profile}`, `http://127.0.0.1:${address.port}/__startup-check`], { windowsHide: true, stdio: 'ignore' })
    const timeout = new Promise((_, reject) => { deadline = setTimeout(() => reject(new Error('Application startup check did not complete within 100 seconds.')), 100000) })
    const exited = new Promise((_, reject) => { child.once('error', reject); child.once('exit', code => reject(new Error(`Chromium exited before application checks completed (code ${code}).`))) })
    const outcome = await Promise.race([result, timeout, exited])
    console.log('Application startup browser result', outcome)
    assert.equal(outcome.ok, true, outcome.error)
    assert.equal(outcome.editor, true)
    assert.equal(outcome.flowchart, true)
    assert.equal(outcome.publicPages, 10)
    assert.equal(outcome.protectedPages, 7)
  } finally {
    clearTimeout(deadline)
    await server.close()
    if (child && child.exitCode === null) await new Promise(resolve => { child.once('exit', resolve); child.kill() })
    if (dirname(resolve(profile)) !== resolve(tmpdir()) || !profile.includes('codesense-app-startup-')) throw new Error('Refusing to remove a browser profile outside the startup test temporary directory.')
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
})
