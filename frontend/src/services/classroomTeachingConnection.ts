import type { RealtimeChannel } from '@supabase/supabase-js'
import { supabase } from './supabase'
import { readRtcConfiguration } from './rtcConfiguration'
import { configureScreenShareSender } from './screenShareVideo'
import { heartbeatTeachingLesson, heartbeatTeachingViewer, joinTeachingLesson, readTeachingViewers } from './classroomTeaching'

type Signal = { kind: 'ready' } | { kind: 'offer' | 'answer'; sdp: string }
export interface TeachingConnection { close: () => Promise<void> }

function parseSignal(value: unknown): Signal {
  if (!value || typeof value !== 'object' || !('kind' in value)) throw new TypeError('The teaching connection received an invalid signaling message.')
  if (value.kind === 'ready') return { kind: 'ready' }
  if ((value.kind !== 'offer' && value.kind !== 'answer') || !('sdp' in value) || typeof value.sdp !== 'string' || value.sdp.length > 128000) throw new TypeError('The teaching connection received an invalid WebRTC description.')
  return { kind: value.kind, sdp: value.sdp }
}
async function openSignal(topic: string, receive: (message: Signal) => void, onError: (error: Error) => void): Promise<RealtimeChannel> {
  await supabase.realtime.setAuth()
  for (let attempt = 1; attempt <= 2; attempt++) {
    const channel = supabase.channel(topic, { config: { private: true, broadcast: { ack: true, self: false } } })
    channel.on('broadcast', { event: 'teaching-signal' }, ({ payload }) => {
      try { receive(parseSignal(payload)) } catch (error) { onError(error instanceof Error ? error : new Error(String(error))) }
    })
    try {
      await new Promise<void>((resolve, reject) => {
        let joined = false
        const timer = window.setTimeout(() => reject(new Error(`Teaching channel ${topic} did not authorize within 15 seconds. Check classroom_teaching.sql and Realtime private-channel policies.`)), 15000)
        channel.subscribe(status => {
          if (status === 'SUBSCRIBED') { joined = true; window.clearTimeout(timer); resolve() }
          else if (['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(status)) {
            window.clearTimeout(timer)
            const error = new Error(`Teaching channel ${topic} ${status}. Rejoin the lesson after checking your connection.`)
            if (joined) onError(error); else reject(error)
          }
        })
      })
      return channel
    } catch (error) {
      await supabase.removeChannel(channel)
      console.warn('Teaching signaling subscription failed', { topic, attempt, error })
      if (attempt === 2) throw error
    }
  }
  throw new Error(`Teaching signaling exhausted its connection attempts for ${topic}.`)
}
async function sendSignal(channel: RealtimeChannel, message: Signal): Promise<void> {
  for (let attempt = 1; attempt <= 2; attempt++) {
    if (channel.state !== 'joined') throw new Error(`Teaching signaling disconnected from ${channel.topic}. Rejoin the lesson.`)
    const response = await channel.send({ type: 'broadcast', event: 'teaching-signal', payload: message }, { timeout: 5000 })
    if (response === 'ok') return
    console.warn('Teaching signal delivery failed', { topic: channel.topic, kind: message.kind, attempt, response })
    if (attempt === 2) throw new Error(`Teaching ${message.kind} delivery failed: ${response}.`)
  }
}
async function closeChannels(channels: RealtimeChannel[]): Promise<void> {
  const results = await Promise.allSettled(channels.map(channel => supabase.removeChannel(channel)))
  const failures = results.flatMap(result => result.status === 'rejected' ? [result.reason] : result.value === 'ok' ? [] : [new Error(`Teaching channel removal failed: ${result.value}.`)])
  if (failures.length > 0) throw new AggregateError(failures, 'Could not close all private teaching channels.')
}
async function gatheredDescription(peer: RTCPeerConnection): Promise<string> {
  if (peer.iceGatheringState !== 'complete') await new Promise<void>((resolve, reject) => {
    const changed = (): void => { if (peer.iceGatheringState === 'complete') { window.clearTimeout(timer); peer.removeEventListener('icegatheringstatechange', changed); resolve() } }
    const timer = window.setTimeout(() => { peer.removeEventListener('icegatheringstatechange', changed); reject(new Error('Teaching network discovery timed out. Check STUN connectivity and the self-hosted TURN relay.')) }, 15000)
    peer.addEventListener('icegatheringstatechange', changed)
  })
  if (!peer.localDescription?.sdp) throw new Error('The browser did not create a teaching video connection description.')
  return peer.localDescription.sdp
}

/** Each viewer receives native WebRTC video; Realtime carries only private SDP signaling. */
export async function publishTeaching(lessonId: string, stream: MediaStream, onViewers: (count: number) => void, onWarning: (error: Error) => void, onError: (error: Error) => void): Promise<TeachingConnection> {
  const configuration = await readRtcConfiguration(`/api/classroom-teaching/${lessonId}/ice`)
  const peers = new Map<string, TeachingConnection>()
  const refused = new Set<string>()
  let closed = false
  let polling = false
  let timer: number | null = null
  let heartbeat: number | null = null
  const close = async (): Promise<void> => {
    if (closed) return
    closed = true
    if (timer !== null) window.clearInterval(timer)
    if (heartbeat !== null) window.clearInterval(heartbeat)
    const connections = [...peers.values()]; peers.clear(); onViewers(0)
    const results = await Promise.allSettled(connections.map(connection => connection.close()))
    const failures = results.filter(result => result.status === 'rejected')
    if (failures.length) throw new AggregateError(failures, 'Some teaching viewer connections could not close.')
  }
  const addViewer = async (viewerId: string): Promise<void> => {
    const peer = new RTCPeerConnection(configuration)
    const channels: RealtimeChannel[] = []
    let stopped = false
    let offering = false
    let offered = false
    let answering = false
    let deadline: number | null = null
    const release = async (): Promise<void> => {
      if (!stopped) {
        stopped = true
        if (deadline !== null) window.clearTimeout(deadline)
        peer.onconnectionstatechange = null; peer.close(); peers.delete(viewerId); onViewers(peers.size)
      }
      await closeChannels(channels.splice(0))
    }
    const fail = (error: Error): void => {
      if (stopped) return
      refused.add(viewerId)
      void release().catch(onWarning)
      onWarning(new Error(`Viewer ${viewerId} disconnected: ${error.message} Ask the student to rejoin.`))
    }
    try {
      const senders = stream.getTracks().map(track => peer.addTrack(track, stream))
      let outbound: RealtimeChannel | null = null
      const receive = async (message: Signal): Promise<void> => {
        if (stopped || closed) return
        if (message.kind === 'answer') {
          if (answering || peer.remoteDescription) return
          answering = true
          await peer.setRemoteDescription({ type: 'answer', sdp: message.sdp })
          answering = false
          return
        }
        if (message.kind !== 'ready' || offering || offered || !outbound) return
        offering = true
        await peer.setLocalDescription(await peer.createOffer())
        for (const sender of senders.filter(value => value.track?.kind === 'video')) {
          await configureScreenShareSender(sender)
        }
        await sendSignal(outbound, { kind: 'offer', sdp: await gatheredDescription(peer) })
        offered = true; offering = false
        deadline = window.setTimeout(() => { if (peer.connectionState !== 'connected') fail(new Error('WebRTC could not reach this network. A self-hosted TURN relay may be required.')) }, 20000)
      }
      channels.push(await openSignal(`classroom-teaching:${lessonId}:${viewerId}:to-professor`, message => { void receive(message).catch(fail) }, fail))
      if (closed || stopped) { await release(); return }
      outbound = await openSignal(`classroom-teaching:${lessonId}:${viewerId}:to-viewer`, () => {}, fail)
      channels.push(outbound)
      if (closed || stopped) { await release(); return }
      peer.onconnectionstatechange = () => { if (peer.connectionState === 'failed') fail(new Error('The video connection failed. Check available upload bandwidth and relay configuration.')); else if (peer.connectionState === 'connected') { if (deadline !== null) window.clearTimeout(deadline) } }
      peers.set(viewerId, { close: release }); onViewers(peers.size)
    } catch (error) { await release(); throw error }
  }
  const poll = async (): Promise<void> => {
    if (closed || polling) return
    polling = true
    try {
      const viewers = await readTeachingViewers(lessonId)
      if (closed) return
      const ids = new Set(viewers.map(viewer => viewer.id))
      for (const [id, connection] of peers) if (!ids.has(id)) await connection.close()
      await Promise.all(viewers.filter(viewer => !peers.has(viewer.id) && !refused.has(viewer.id)).map(async viewer => {
        try { await addViewer(viewer.id) } catch (error) { refused.add(viewer.id); onWarning(error instanceof Error ? error : new Error(String(error))) }
      }))
    } catch (error) { if (!closed) onError(error instanceof Error ? error : new Error(String(error))) }
    finally { polling = false }
  }
  await heartbeatTeachingLesson(lessonId)
  let sendingHeartbeat = false
  heartbeat = window.setInterval(() => {
    if (closed || sendingHeartbeat) return
    sendingHeartbeat = true
    void heartbeatTeachingLesson(lessonId).catch(error => { if (!closed) onError(error instanceof Error ? error : new Error(String(error))) }).finally(() => { sendingHeartbeat = false })
  }, 5000)
  void poll()
  timer = window.setInterval(() => { void poll() }, 3000)
  return { close }
}

export async function watchTeaching(lessonId: string, onStream: (stream: MediaStream) => void, onError: (error: Error) => void): Promise<TeachingConnection> {
  const configuration = await readRtcConfiguration(`/api/classroom-teaching/${lessonId}/ice`)
  const viewerId = await joinTeachingLesson(lessonId)
  const peer = new RTCPeerConnection(configuration)
  const channels: RealtimeChannel[] = []
  let closed = false
  let negotiating = false
  let timer: number | null = null
  let outbound: RealtimeChannel | null = null
  const close = async (): Promise<void> => {
    if (!closed) {
      closed = true
      if (timer !== null) window.clearInterval(timer)
      peer.ontrack = null; peer.onconnectionstatechange = null; peer.close()
    }
    await closeChannels(channels.splice(0))
  }
  const fail = (error: Error): void => { if (!closed) { void close().catch(onError); onError(error) } }
  const receive = async (message: Signal): Promise<void> => {
    if (message.kind !== 'offer' || closed || negotiating || !outbound || peer.remoteDescription) return
    negotiating = true
    await peer.setRemoteDescription({ type: 'offer', sdp: message.sdp })
    await peer.setLocalDescription(await peer.createAnswer())
    await sendSignal(outbound, { kind: 'answer', sdp: await gatheredDescription(peer) })
    negotiating = false
  }
  try {
    peer.ontrack = event => { if (!event.streams[0]) { fail(new Error('The live teaching stream has no playable media.')); return }; onStream(event.streams[0]) }
    peer.onconnectionstatechange = () => { if (peer.connectionState === 'failed') fail(new Error('The live video connection failed. Rejoin the lesson; this network may require a self-hosted TURN relay.')) }
    channels.push(await openSignal(`classroom-teaching:${lessonId}:${viewerId}:to-viewer`, message => { void receive(message).catch(fail) }, fail))
    if (closed) throw new Error('The teaching viewer was closed during connection setup.')
    outbound = await openSignal(`classroom-teaching:${lessonId}:${viewerId}:to-professor`, () => {}, fail)
    channels.push(outbound)
    if (closed) throw new Error('The teaching viewer was closed during connection setup.')
    await sendSignal(outbound, { kind: 'ready' })
    if (closed) throw new Error('The teaching viewer disconnected during its initial handshake. Rejoin the lesson.')
    let ticking = false
    const startedAt = Date.now()
    timer = window.setInterval(() => {
      if (closed || ticking) return
      ticking = true
      void (async () => {
        await heartbeatTeachingViewer(viewerId)
        if (peer.connectionState !== 'connected' && Date.now() - startedAt > 45000) throw new Error('The professor video did not connect within 45 seconds. Rejoin after checking the network relay and professor upload bandwidth.')
        if (!closed && !peer.remoteDescription && outbound) await sendSignal(outbound, { kind: 'ready' })
      })().catch(error => fail(error instanceof Error ? error : new Error(String(error)))).finally(() => { ticking = false })
    }, 3000)
    return { close }
  } catch (error) { await close(); throw error }
}
