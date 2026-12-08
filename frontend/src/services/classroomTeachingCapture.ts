export interface TeachingCapture { stream: MediaStream; sourceWidth: number; sourceHeight: number; release: () => Promise<void> }

const MIME = 'video/webm;codecs=vp8,opus'
const OUTPUT_WIDTH = 1920
const OUTPUT_HEIGHT = 1080
const OUTPUT_FPS = 30

/** Fit any selected window into a Full HD frame while preserving its proportions. */
export async function prepareTeachingCapture(source: MediaStream): Promise<TeachingCapture> {
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.srcObject = source
  video.setAttribute('aria-hidden', 'true')
  video.tabIndex = -1
  video.style.cssText = 'position:fixed;bottom:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none'
  document.body.append(video)
  const canvas = document.createElement('canvas')
  canvas.width = OUTPUT_WIDTH
  canvas.height = OUTPUT_HEIGHT
  let output: MediaStream | null = null
  let outputTrack: CanvasCaptureMediaStreamTrack | null = null
  let drawing: number | null = null
  let released = false
  const release = async (): Promise<void> => {
    if (released) return
    released = true
    if (drawing !== null) window.clearInterval(drawing)
    video.pause()
    video.srcObject = null
    video.remove()
    output?.getTracks().forEach(track => track.stop())
    source.getTracks().forEach(track => track.stop())
  }
  try {
    const sourceTrack = source.getVideoTracks()[0]
    if (!sourceTrack || sourceTrack.readyState !== 'live') throw new Error('The selected teaching screen has stopped. Select a screen or tab again.')
    if (typeof canvas.captureStream !== 'function') throw new Error('Your browser cannot prepare Full HD recordings. Use an up-to-date desktop Chrome or Edge browser.')
    const context = canvas.getContext('2d', { alpha: false })
    if (!context) throw new Error('The browser could not create the Full HD teaching video surface.')
    await video.play()
    const sourceWidth = video.videoWidth
    const sourceHeight = video.videoHeight
    if (sourceWidth <= 0 || sourceHeight <= 0) throw new Error('The shared screen has no video dimensions. Keep the selected screen or tab open and try again.')
    const draw = (): void => {
      if (video.videoWidth <= 0 || video.videoHeight <= 0) return
      const scale = Math.min(OUTPUT_WIDTH / video.videoWidth, OUTPUT_HEIGHT / video.videoHeight)
      const width = video.videoWidth * scale
      const height = video.videoHeight * scale
      context.fillStyle = '#000'
      context.fillRect(0, 0, OUTPUT_WIDTH, OUTPUT_HEIGHT)
      context.drawImage(video, (OUTPUT_WIDTH - width) / 2, (OUTPUT_HEIGHT - height) / 2, width, height)
      outputTrack?.requestFrame()
    }
    draw()
    output = canvas.captureStream(OUTPUT_FPS)
    const track = output.getVideoTracks()[0]
    if (!track || !('requestFrame' in track) || typeof track.requestFrame !== 'function') throw new Error('Your browser cannot deliver the prepared recording frames. Update desktop Chrome or Edge before recording.')
    outputTrack = track as CanvasCaptureMediaStreamTrack
    const settings = outputTrack.getSettings()
    if (settings.width !== OUTPUT_WIDTH || settings.height !== OUTPUT_HEIGHT || typeof settings.frameRate !== 'number' || settings.frameRate < 24) throw new Error('The browser could not produce the requested 1920×1080 teaching stream at 24–30 fps. Update your browser and check graphics acceleration.')
    outputTrack.contentHint = 'detail'
    for (const track of source.getAudioTracks()) output.addTrack(track)
    // Stopping a track does not emit ended; forward the screen-sharing stop explicitly.
    sourceTrack.addEventListener('ended', () => { track.stop(); track.dispatchEvent(new Event('ended')) }, { once: true })
    draw()
    drawing = window.setInterval(draw, 1000 / OUTPUT_FPS)
    if (sourceTrack.readyState !== 'live') throw new Error('Screen sharing stopped while preparing the recording. Select the screen again.')
    return { stream: output, sourceWidth, sourceHeight, release }
  } catch (error) { await release(); throw error }
}

/** The browser screen chooser must open directly from the professor's Start button. */
export async function captureTeachingScreen(): Promise<TeachingCapture> {
  if (!navigator.mediaDevices?.getDisplayMedia || typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported(MIME)) throw new Error('Live teaching requires a secure page in a desktop browser with screen capture and WebM recording, such as Chrome or Edge.')
  const source = await navigator.mediaDevices.getDisplayMedia({ video: { width: { ideal: OUTPUT_WIDTH }, height: { ideal: OUTPUT_HEIGHT }, frameRate: { ideal: OUTPUT_FPS, max: OUTPUT_FPS } }, audio: true })
  return prepareTeachingCapture(source)
}
