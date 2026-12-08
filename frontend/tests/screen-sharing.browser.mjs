import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from './helpers/viteTestServer.mjs'

const executable = process.env.CODESENSE_CHROMIUM_EXECUTABLE ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const processes = new Set()
after(() => { for (const child of processes) child.kill() })

// Native browser encoding checks run sequentially after the other integrations, without capturing the user's screen or microphone.
test('a window-shaped native stream produces a proportionate 1080p recording and releases capture tracks', { skip: existsSync(executable) ? false : 'Set CODESENSE_CHROMIUM_EXECUTABLE to run the native browser recording check.', timeout: 60000 }, async () => {
  const profile = await mkdtemp(join(tmpdir(), 'codesense-teaching-capture-'))
  let finish
  const result = new Promise(resolve => { finish = resolve })
  const server = await createServer({ root: fileURLToPath(new URL('../', import.meta.url)), plugins: [{ name: 'teaching-capture-check', configureServer: configureCaptureCheck }], server: { host: '127.0.0.1', port: 0, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true, include: ['@supabase/supabase-js', 'tus-js-client'] } })
  function configureCaptureCheck(server) {
  server.middlewares.use('/__capture-result', (request, response) => {
    let body = ''
    request.on('data', chunk => { body += chunk })
    request.on('end', () => { response.end('OK', () => finish(JSON.parse(body))) })
  })
  server.middlewares.use('/__capture-test', (_request, response) => {
    response.setHeader('Content-Type', 'text/html')
    response.end(`<!doctype html><script>
      window.addEventListener('error', event => fetch('/__capture-result', { method: 'POST', body: JSON.stringify({ ok: false, error: event.error?.stack ?? event.message }) }));
      window.addEventListener('unhandledrejection', event => fetch('/__capture-result', { method: 'POST', body: JSON.stringify({ ok: false, error: String(event.reason?.stack ?? event.reason) }) }));
    </script><script type="module">
      import { prepareTeachingCapture } from '/src/services/classroomTeachingCapture.ts';
      import { recordTeachingLesson } from '/src/services/classroomTeachingMedia.ts';
      const check = (condition, message) => { if (!condition) throw new Error(message); };
      const source = document.createElement('canvas'); source.width = 1366; source.height = 650;
      const context = source.getContext('2d'); let frame = 0;
      const draw = () => { context.fillStyle = '#00cc00'; context.fillRect(0, 0, 1366, 650); context.fillStyle = '#fff'; context.fillRect((frame++ * 10) % 1200, 150, 40, 40); };
      draw();
      const timer = setInterval(draw, 1000 / 30);
      const stream = source.captureStream(30);
      let capture;
      let recorder;
      try {
        capture = await prepareTeachingCapture(stream);
        const settings = capture.stream.getVideoTracks()[0].getSettings();
        check(settings.width === 1920 && settings.height === 1080 && settings.frameRate >= 24, 'Output quality is incorrect.');
        check(capture.sourceWidth === 1366 && capture.sourceHeight === 650, 'Source dimensions are incorrect.');
        const parts = [];
        recorder = new MediaRecorder(capture.stream, { mimeType: 'video/webm;codecs=vp8,opus', videoBitsPerSecond: 4000000 });
        let firstDataTimer;
        let receivedData;
        let dataFailed;
        const firstData = new Promise((resolve, reject) => {
          receivedData = resolve; dataFailed = reject;
          firstDataTimer = setTimeout(() => reject(new Error('The native encoder produced no video within 10 seconds.')), 10000);
        });
        const stopped = new Promise((resolve, reject) => { recorder.onstop = resolve; recorder.onerror = () => {
          const error = new Error('Native recording failed.'); clearTimeout(firstDataTimer); dataFailed(error); reject(error);
        }; });
        recorder.ondataavailable = event => { if (event.data.size > 0) { parts.push(event.data); clearTimeout(firstDataTimer); receivedData(); } };
        recorder.start(100);
        await firstData;
        recorder.stop(); await stopped;
        const blob = new Blob(parts, { type: 'video/webm' });
        check(blob.size > 1000, 'The recording has only ' + blob.size + ' bytes.');
        const video = document.createElement('video'); video.muted = true; video.src = URL.createObjectURL(blob);
        await video.play();
        check(video.videoWidth === 1920 && video.videoHeight === 1080, 'The encoded recording is not Full HD.');
        const pixels = document.createElement('canvas'); pixels.width = 1920; pixels.height = 1080;
        const picture = pixels.getContext('2d'); picture.drawImage(video, 0, 0);
        const border = picture.getImageData(5, 5, 1, 1).data;
        const content = picture.getImageData(5, 540, 1, 1).data;
        check(border[0] < 20 && border[1] < 20 && border[2] < 20, 'Aspect-preserving padding is missing.');
        check(content[1] > 150 && content[0] < 30, 'The shared window content was lost.');
        video.pause(); URL.revokeObjectURL(video.src); video.removeAttribute('src'); video.load();
        await capture.release(); await capture.release();
        check([...stream.getTracks(), ...capture.stream.getTracks()].every(track => track.readyState === 'ended'), 'Capture tracks were not released.');
        const emptyTrack = new MediaStreamTrackGenerator({ kind: 'video' });
        const emptyStream = new MediaStream([emptyTrack]);
        const recordingErrors = [];
        try {
          const emptyRecording = recordTeachingLesson({ id: 'empty-capture-check' }, emptyStream,
            () => { throw new Error('An empty recording must never be reported as saved.'); },
            error => recordingErrors.push(error.message));
          let emptyFailure;
          try { await emptyRecording.stop(); } catch (error) { emptyFailure = error; }
          check(emptyFailure instanceof Error && emptyFailure.message.includes('no encoded video data'), 'An empty recording was reported as complete.');
          check(recordingErrors.length === 1, 'The empty recording failure was not surfaced once.');
        } finally { emptyTrack.stop(); }
        await fetch('/__capture-result', { method: 'POST', body: JSON.stringify({ ok: true, width: settings.width, height: settings.height, fps: settings.frameRate, bytes: blob.size }) });
      } catch (error) {
        await fetch('/__capture-result', { method: 'POST', body: JSON.stringify({ ok: false, error: error.stack }) });
      } finally { clearInterval(timer); if (recorder?.state === 'recording') recorder.stop(); await capture?.release(); stream.getTracks().forEach(track => track.stop()); }
    </script>`)
  })
  }
  let child
  let deadline
  try {
    await server.listen()
    const address = server.httpServer.address()
    assert.ok(address && typeof address === 'object')
    child = spawn(executable, ['--headless=new', '--no-first-run', '--no-default-browser-check', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', `--user-data-dir=${profile}`, `http://127.0.0.1:${address.port}/__capture-test`], { windowsHide: true, stdio: 'ignore' })
    processes.add(child)
    const timeout = new Promise((_, reject) => { deadline = setTimeout(() => reject(new Error('Native classroom capture did not complete within 40 seconds.')), 40000) })
    const exited = new Promise((_, reject) => { child.once('error', reject); child.once('exit', code => reject(new Error(`Chromium exited before the capture check completed (code ${code}).`))) })
    const outcome = await Promise.race([result, timeout, exited])
    assert.equal(outcome.ok, true, outcome.error)
    assert.equal(outcome.width, 1920)
    assert.equal(outcome.height, 1080)
    assert.ok(outcome.fps >= 24)
  } finally {
    clearTimeout(deadline)
    await server.close()
    if (child && child.exitCode === null) await new Promise(resolve => { child.once('exit', resolve); child.kill() })
    processes.delete(child)
    if (dirname(resolve(profile)) !== resolve(tmpdir()) || !profile.includes('codesense-teaching-capture-')) throw new Error('Refusing to remove a browser profile outside the capture test temporary directory.')
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
})

// Two real browser peers exercise video encoding, ICE negotiation, encrypted controls and cleanup without screen capture.
test('live help delivers native Full HD video and direct control messages without recorded chunks', { skip: existsSync(executable) ? false : 'Set CODESENSE_CHROMIUM_EXECUTABLE for the native WebRTC check.', timeout: 60000 }, async () => {
  const profile = await mkdtemp(join(tmpdir(), 'codesense-support-video-'))
  let finish
  const result = new Promise(resolve => { finish = resolve })
  const server = await createServer({
    root: fileURLToPath(new URL('../', import.meta.url)),
    server: { host: '127.0.0.1', port: 0, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true },
    plugins: [{ name: 'native-support-video-check', configureServer(vite) {
      vite.middlewares.use('/__support-result', (request, response) => {
        let body = ''
        request.on('data', chunk => { body += chunk })
        request.on('end', () => { finish(JSON.parse(body)); response.end('OK') })
      })
      vite.middlewares.use('/__support-test', (_request, response) => {
        response.setHeader('Content-Type', 'text/html')
        response.end(`<!doctype html><body><video id="received" autoplay muted playsinline></video><script type="module">
          import { createSupportPublisherVideo, createSupportViewerVideo } from '/src/services/supportVideo.ts';
          import { parseSupportMessage } from '/src/services/supportProtocol.ts';
          const check = (condition, message) => { if (!condition) throw new Error(message); };
          const video = document.getElementById('received');
          const source = document.createElement('canvas'); source.width = 1920; source.height = 1080;
          const context = source.getContext('2d'); let frame = 0;
          const draw = () => { context.fillStyle = '#102030'; context.fillRect(0,0,1920,1080); context.fillStyle = '#fff'; context.font = '32px monospace'; context.fillText('int main() { return 0; }',40,100); context.fillRect((frame++ * 17) % 1800,250,80,80); };
          draw(); const timer = setInterval(draw,1000/30); const stream = source.captureStream(30);
          let publisher; let viewer; let rejectConnection; let publisherReady = false; let viewerReady = false; let controlReceived = false; let chatReceived = false;
          const signals = []; const failure = new Promise((_,reject) => { rejectConnection = reject; });
          const fail = error => rejectConnection(error);
          const signal = async (target, value, senderId) => { signals.push(value.kind); const message = parseSupportMessage({...value, senderId,streamId:'stream'}); await target.receiveSignal(message); };
          try {
            publisher = createSupportPublisherVideo(stream,{iceServers:[]},{
              onSignal: value => signal(viewer,value,'learner'), onStream: () => fail(new Error('Unexpected reverse video')),
              onConnected: value => { publisherReady = value; }, onError: fail,
              onMessage: message => { check(message.kind === 'control' && message.command.kind === 'pointer','Control did not arrive intact'); controlReceived = true; publisher.sendMessage({kind:'chat',senderId:'learner',streamId:'stream',id:'reply',text:'Acknowledged'}); }
            });
            viewer = createSupportViewerVideo({iceServers:[]},{
              onSignal: value => signal(publisher,value,'admin'), onConnected: value => { viewerReady = value; }, onError: fail,
              onStream: stream => { video.srcObject = stream; video.play().catch(fail); },
              onMessage: message => { check(message.kind === 'chat' && message.text === 'Acknowledged','Chat reply did not arrive'); chatReceived = true; }
            });
            await publisher.start();
            const ready = async () => {
              const until = performance.now()+20000;
              while (!(publisherReady && viewerReady && video.videoWidth === 1920 && video.videoHeight === 1080)) {
                if (performance.now()>until) throw new Error('Full HD native video did not connect: '+video.videoWidth+'x'+video.videoHeight);
                await new Promise(resolve => setTimeout(resolve,100));
              }
              const sent = performance.now();
              viewer.sendMessage({kind:'control',senderId:'admin',streamId:'stream',sequence:1,command:{kind:'pointer',x:0.25,y:0.75}});
              while (!chatReceived) { if (performance.now()-sent>2000) throw new Error('Direct control/chat did not arrive within two seconds'); await new Promise(resolve=>setTimeout(resolve,10)); }
              const controlRoundTripMs = performance.now()-sent;
              await new Promise(resolve=>setTimeout(resolve,5000));
              const quality = await viewer.readQuality();
              check(quality.width === 1920 && quality.height === 1080,'Receiver statistics are not Full HD: '+JSON.stringify(quality));
              check(quality.framesPerSecond >= 20,'Native motion is not smooth: '+JSON.stringify(quality));
              check(signals.every(kind=>['offer','answer','ice'].includes(kind)),'Video or controls leaked into signaling');
              check(controlReceived && chatReceived,'Direct control/chat were lost');
              viewer.close(); publisher.close();
              let refused = false; try { viewer.sendMessage({kind:'ended',senderId:'admin',streamId:'stream'}); } catch { refused = true; }
              check(refused,'Closed peer still accepts controls');
              return {ok:true,...quality,controlRoundTripMs,signals:signals.length};
            };
            const outcome = await Promise.race([ready(),failure]);
            await fetch('/__support-result',{method:'POST',body:JSON.stringify(outcome)});
          } catch(error) { await fetch('/__support-result',{method:'POST',body:JSON.stringify({ok:false,error:error.stack})}); }
          finally { clearInterval(timer); viewer?.close(); publisher?.close(); video.srcObject=null; stream.getTracks().forEach(track=>track.stop()); }
        </script>`)
      })
    } }],
  })
  let child
  let deadline
  try {
    await server.listen()
    const address = server.httpServer.address()
    assert.ok(address && typeof address === 'object')
    child = spawn(executable, ['--headless=new', '--no-first-run', '--no-default-browser-check', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', `--user-data-dir=${profile}`, `http://127.0.0.1:${address.port}/__support-test`], { windowsHide: true, stdio: 'ignore' })
    const timeout = new Promise((_, reject) => { deadline = setTimeout(() => reject(new Error('Native WebRTC check did not complete within 45 seconds.')),45000) })
    const exited = new Promise((_, reject) => { child.once('error',reject); child.once('exit',code=>reject(new Error(`Browser exited before WebRTC verification (code ${code}).`))) })
    const outcome = await Promise.race([result,timeout,exited])
    assert.equal(outcome.ok,true,outcome.error)
    assert.equal(outcome.width,1920)
    assert.equal(outcome.height,1080)
    assert.ok(outcome.controlRoundTripMs < 2000)
    console.info('Local WebRTC result',outcome)
  } finally {
    clearTimeout(deadline)
    if (child && child.exitCode === null) await new Promise(resolve=>{child.once('exit',resolve);child.kill()})
    await server.close()
    if (dirname(resolve(profile)) !== resolve(tmpdir()) || !profile.includes('codesense-support-video-')) throw new Error('Refusing to remove a browser profile outside the WebRTC test temporary directory.')
    await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200})
  }
})
