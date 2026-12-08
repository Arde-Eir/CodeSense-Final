import { parseSupportMessage, type SupportMessage, type SupportSignal } from './supportProtocol'
import { configureScreenShareSender } from './screenShareVideo'

export interface SupportVideoQuality {
  width: number; height: number; framesPerSecond: number; roundTripMs: number | null; bufferMs: number | null
}
export interface SupportVideoPeer {
  receiveSignal: (signal: SupportSignal) => Promise<void>
  sendMessage: (message: SupportMessage) => void
  readQuality: () => Promise<SupportVideoQuality>
  close: () => void
}
interface PeerCallbacks {
  onSignal: (signal: SupportSignal) => Promise<void>
  onMessage: (message: SupportMessage) => void
  onStream: (stream: MediaStream) => void
  onConnected: (connected: boolean) => void
  onError: (error: Error) => void
}
interface PeerConnection extends Omit<SupportVideoPeer, 'receiveSignal'> {
  peer: RTCPeerConnection
  attachChannel: (channel: RTCDataChannel) => void
  receiveCandidate: (candidate: RTCIceCandidateInit) => Promise<void>
  describeRemote: (description: RTCSessionDescriptionInit) => Promise<void>
  sendSignal: (signal: SupportSignal) => Promise<void>
}

export const assertSupportVideoPlayback = (): void => {
  if (typeof RTCPeerConnection === 'undefined') throw new Error('Live help requires a current browser with native WebRTC video playback.')
}

export const assertSupportVideoCapture = (): void => {
  if (typeof RTCPeerConnection === 'undefined' || !navigator.mediaDevices?.getDisplayMedia) {
    throw new Error('Live help requires HTTPS and a desktop browser with WebRTC tab sharing, such as current Chrome or Edge.')
  }
}

function openPeer(configuration: RTCConfiguration, callbacks: PeerCallbacks): PeerConnection {
  const peer = new RTCPeerConnection(configuration)
  const candidates: RTCIceCandidateInit[] = []
  let channel: RTCDataChannel | null = null
  let closed = false
  let sendingSignal = Promise.resolve()
  const deadline = window.setTimeout(() => fail(new Error('Live help could not establish a direct video connection within 25 seconds. Check both connections; restricted networks may require the self-hosted TURN relay.')), 25000)
  const connected = (): void => {
    const ready = !closed && peer.connectionState === 'connected' && channel?.readyState === 'open'
    if (ready) window.clearTimeout(deadline)
    callbacks.onConnected(ready)
  }
  const close = (): void => {
    if (closed) return
    closed = true
    window.clearTimeout(deadline)
    peer.onicecandidate = null; peer.ontrack = null; peer.onconnectionstatechange = null; peer.ondatachannel = null
    if (channel) { channel.onmessage = null; channel.onopen = null; channel.onclose = null; channel.onerror = null; channel.close() }
    peer.close()
    callbacks.onConnected(false)
  }
  const fail = (error: Error): void => { if (!closed) { close(); callbacks.onError(error) } }
  const sendSignal = async (signal: SupportSignal): Promise<void> => { if (!closed) await callbacks.onSignal(signal) }
  peer.onicecandidate = event => {
    if (!event.candidate || closed) return
    const candidate = event.candidate.toJSON()
    sendingSignal = sendingSignal.then(() => sendSignal({ kind: 'ice', candidate })).catch((error: Error) => fail(error))
  }
  peer.ontrack = event => callbacks.onStream(new MediaStream([event.track]))
  peer.onconnectionstatechange = () => {
    if (peer.connectionState === 'failed') fail(new Error('The live-help video connection failed. Check upload bandwidth and the self-hosted relay configuration.'))
    else connected()
  }
  const attachChannel = (nextChannel: RTCDataChannel): void => {
    if (closed || channel) { nextChannel.close(); fail(new Error('Live help received an unexpected additional control connection.')); return }
    channel = nextChannel
    channel.onopen = connected
    channel.onclose = () => fail(new Error('The live-help control connection closed. Start a new help session.'))
    channel.onerror = () => fail(new Error('The browser could not deliver live-help control messages.'))
    channel.onmessage = event => {
      try {
        if (typeof event.data !== 'string' || event.data.length > 64000) throw new TypeError('Live help received an invalid control message.')
        callbacks.onMessage(parseSupportMessage(JSON.parse(event.data)))
      } catch (error) { fail(error instanceof Error ? error : new Error(String(error))) }
    }
  }
  const receiveCandidate = async (candidate: RTCIceCandidateInit): Promise<void> => {
    if (closed) return
    if (!peer.remoteDescription) {
      if (candidates.length >= 128) throw new RangeError('Live help received too many pending ICE candidates.')
      candidates.push(candidate)
    } else await peer.addIceCandidate(candidate)
  }
  const describeRemote = async (description: RTCSessionDescriptionInit): Promise<void> => {
    await peer.setRemoteDescription(description)
    for (const candidate of candidates.splice(0)) await peer.addIceCandidate(candidate)
  }
  const sendMessage = (message: SupportMessage): void => {
    if (closed || channel?.readyState !== 'open') throw new Error('Live help is disconnected. Wait for the shared tab before sending actions or chat.')
    if (channel.bufferedAmount > 64000) throw new Error('The live-help control connection is congested. Wait for the connection to catch up.')
    channel.send(JSON.stringify(message))
  }
  const readQuality = async (): Promise<SupportVideoQuality> => {
    const quality: SupportVideoQuality = { width: 0, height: 0, framesPerSecond: 0, roundTripMs: null, bufferMs: null }
    const report = await peer.getStats()
    report.forEach((entry: RTCInboundRtpStreamStats & RTCIceCandidatePairStats) => {
      if (entry.type === 'inbound-rtp' && entry.kind === 'video') {
        quality.width = entry.frameWidth ?? 0; quality.height = entry.frameHeight ?? 0; quality.framesPerSecond = entry.framesPerSecond ?? 0
        if (typeof entry.jitterBufferDelay === 'number' && typeof entry.jitterBufferEmittedCount === 'number' && entry.jitterBufferEmittedCount > 0) quality.bufferMs = Math.round(entry.jitterBufferDelay * 1000 / entry.jitterBufferEmittedCount)
      }
      if (entry.type === 'candidate-pair' && entry.state === 'succeeded' && entry.nominated && typeof entry.currentRoundTripTime === 'number') quality.roundTripMs = Math.round(entry.currentRoundTripTime * 1000)
    })
    return quality
  }
  return { peer, close, attachChannel, receiveCandidate, describeRemote, sendSignal, sendMessage, readQuality }
}

export function createSupportPublisherVideo(stream: MediaStream, configuration: RTCConfiguration, callbacks: PeerCallbacks): SupportVideoPeer & { start: () => Promise<void> } {
  if (stream.getVideoTracks().length !== 1 || stream.getVideoTracks()[0].readyState !== 'live') throw new TypeError('Live help requires one active shared-tab video track.')
  const connection = openPeer(configuration, callbacks)
  const senders = stream.getVideoTracks().map(track => connection.peer.addTrack(track, stream))
  connection.attachChannel(connection.peer.createDataChannel('live-help-controls', { ordered: true }))
  return {
    close: connection.close, sendMessage: connection.sendMessage, readQuality: connection.readQuality,
    start: async () => {
      await connection.peer.setLocalDescription(await connection.peer.createOffer())
      for (const sender of senders) await configureScreenShareSender(sender)
      const sdp = connection.peer.localDescription?.sdp
      if (!sdp) throw new Error('The browser did not create the live-help video offer.')
      await connection.sendSignal({ kind: 'offer', sdp })
    },
    receiveSignal: async signal => {
      if (signal.kind === 'ice') await connection.receiveCandidate(signal.candidate)
      else if (signal.kind === 'answer' && !connection.peer.remoteDescription) await connection.describeRemote({ type: 'answer', sdp: signal.sdp })
      else if (signal.kind === 'offer') throw new TypeError('The learner received an unexpected video offer.')
    },
  }
}

export function createSupportViewerVideo(configuration: RTCConfiguration, callbacks: PeerCallbacks): SupportVideoPeer {
  const connection = openPeer(configuration, callbacks)
  connection.peer.ondatachannel = event => connection.attachChannel(event.channel)
  let offer: string | null = null
  let answer: string | null = null
  return {
    close: connection.close, sendMessage: connection.sendMessage, readQuality: connection.readQuality,
    receiveSignal: async signal => {
      if (signal.kind === 'ice') { await connection.receiveCandidate(signal.candidate); return }
      if (signal.kind !== 'offer') throw new TypeError('The administrator received an unexpected video answer.')
      if (offer !== null) {
        if (offer !== signal.sdp) throw new Error('The live-help video offer changed unexpectedly. Start a new help session.')
        if (answer !== null) await connection.sendSignal({ kind: 'answer', sdp: answer })
        return
      }
      offer = signal.sdp
      await connection.describeRemote({ type: 'offer', sdp: signal.sdp })
      await connection.peer.setLocalDescription(await connection.peer.createAnswer())
      answer = connection.peer.localDescription?.sdp ?? null
      if (!answer) throw new Error('The browser did not create the live-help video answer.')
      await connection.sendSignal({ kind: 'answer', sdp: answer })
    },
  }
}
